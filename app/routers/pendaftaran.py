from datetime import date, time
from typing import Literal
import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from psycopg.types.json import Jsonb

from app.auth import pengguna_saat_ini
from app.db import pool
from app.routers.referral import cek_dan_kunci_referral, normalisasi_kode

router = APIRouter(tags=["pendaftaran"])

MAKS_REFERRAL_PER_PENDAFTARAN = 5


def _batas_maks_referral(jumlah_peserta: int) -> int:
    return min(max(1, int(jumlah_peserta)), MAKS_REFERRAL_PER_PENDAFTARAN)


class PasangReferralPayload(BaseModel):
    kode: str = Field(min_length=1, max_length=50)


def _kumpulkan_referral_awal(data: "PendaftaranBaru") -> list[str]:
    kandidat: list[str] = []
    seen: set[str] = set()
    for raw in [data.kode_referral, *data.kode_referrals]:
        if raw and raw.strip():
            kode = normalisasi_kode(raw)
            if kode not in seen:
                seen.add(kode)
                kandidat.append(kode)
    return kandidat


def _hitung_harga_final_per_peserta(
    harga_awal: float,
    referrals: list[dict],
    jumlah_peserta: int,
) -> int:
    total_persen = sum(float(item["diskon_persen"]) for item in referrals)
    peserta = max(1, int(jumlah_peserta))
    faktor = max(0.0, 1.0 - total_persen / (100.0 * peserta))
    return int(round(float(harga_awal) * faktor))


def _daftar_referral_pendaftaran(conn, no: int) -> list[dict]:
    rows = conn.execute(
        """SELECT pr.kode_referral AS kode,
                  pr.diskon_persen,
                  pr.nim_peserta,
                  a.nama AS nama_peserta
           FROM pendaftaran_referral pr
           LEFT JOIN anggota a ON a.nim = pr.nim_peserta
           WHERE pr.no_pendaftaran = %s
           ORDER BY pr.ditambahkan ASC, pr.kode_referral ASC""",
        (no,),
    ).fetchall()
    return [
        {
            "kode": row["kode"],
            "diskon_persen": float(row["diskon_persen"]),
            "nim_peserta": row["nim_peserta"],
            "nama_peserta": row["nama_peserta"],
        }
        for row in rows
    ]


class PilihanMataKuliah(BaseModel):
    kode_mk: str
    tutor_nim: str
    paket_sesi_id: int
    tipe_paket_id: int | None = None
    jumlah_peserta: int | None = Field(default=None, ge=1, le=20)
    modul_ids: list[str] = Field(min_length=1)
    jenis_kelas: Literal["online", "offline"]
    lokasi_offline: Literal[
        "Golden Corner",
        "Departemen Matematika",
        "Plaza Fisika",
        "Departemen Fisika",
    ] | None = None


class PendaftaranBaru(BaseModel):
    tipe_paket_id: int
    paket_sesi_id: int
    jenis_kelas: Literal["online", "offline"]
    lokasi_offline: Literal[
        "Golden Corner",
        "Departemen Matematika",
        "Plaza Fisika",
        "Departemen Fisika",
    ] | None = None
    tutor_nim: str | None = None
    kode_referral: str | None = None
    kode_referrals: list[str] = Field(default_factory=list)
    kode_mk: list[str] = Field(min_length=1)
    modul_ids: list[str] = Field(min_length=1)
    jumlah_peserta: int = Field(default=1, ge=1, le=20)
    pilihan_matkul: list[PilihanMataKuliah] = Field(default_factory=list)


@router.post("/pendaftaran", status_code=201)
def buat_pendaftaran(data: PendaftaranBaru, pengguna: dict = Depends(pengguna_saat_ini)):
    if not pengguna["is_pelanggan"]:
        raise HTTPException(status_code=403, detail="Hanya untuk pelanggan")
    if data.jenis_kelas == "offline" and data.lokasi_offline is None:
        raise HTTPException(status_code=400, detail="Pilih lokasi untuk kelas offline")
    if data.jenis_kelas == "online" and data.lokasi_offline is not None:
        raise HTTPException(status_code=400, detail="Lokasi hanya berlaku untuk kelas offline")
    with pool.connection() as conn:
        try:
            if len(data.modul_ids) != len(set(data.modul_ids)):
                raise HTTPException(status_code=400, detail="Pilih materi yang berbeda")

            if data.pilihan_matkul:
                pilihan_codes = [item.kode_mk for item in data.pilihan_matkul]
                pilihan_modul_ids = [
                    modul_id
                    for item in data.pilihan_matkul
                    for modul_id in item.modul_ids
                ]
                if data.jenis_kelas != data.pilihan_matkul[0].jenis_kelas:
                    raise HTTPException(
                        status_code=400,
                        detail="Format kelas utama harus sama dengan pilihan mata kuliah pertama",
                    )
                if data.lokasi_offline != data.pilihan_matkul[0].lokasi_offline:
                    raise HTTPException(
                        status_code=400,
                        detail="Lokasi utama harus sama dengan pilihan mata kuliah pertama",
                    )
                for pilihan in data.pilihan_matkul:
                    if pilihan.jenis_kelas == "offline" and pilihan.lokasi_offline is None:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Pilih lokasi offline untuk mata kuliah {pilihan.kode_mk}",
                        )
                    if pilihan.jenis_kelas == "online" and pilihan.lokasi_offline is not None:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Lokasi hanya berlaku untuk kelas offline ({pilihan.kode_mk})",
                        )
                if len(pilihan_codes) != len(set(pilihan_codes)):
                    raise HTTPException(status_code=400, detail="Pilih tutor dan paket satu kali untuk setiap mata kuliah")
                if set(pilihan_codes) != set(data.kode_mk):
                    raise HTTPException(status_code=400, detail="Pilihan tutor tidak sesuai dengan mata kuliah")
                if set(pilihan_modul_ids) != set(data.modul_ids) or len(pilihan_modul_ids) != len(data.modul_ids):
                    raise HTTPException(status_code=400, detail="Materi tidak sesuai dengan pilihan mata kuliah")

                for pilihan in data.pilihan_matkul:
                    tipe_id_matkul = pilihan.tipe_paket_id or data.tipe_paket_id
                    tipe_row = conn.execute(
                        """SELECT min_peserta, maks_peserta, nama_tipe
                           FROM tipe_paket WHERE tipe_paket_id = %s""",
                        (tipe_id_matkul,),
                    ).fetchone()
                    if not tipe_row:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Tipe paket peserta tidak ditemukan untuk mata kuliah {pilihan.kode_mk}",
                        )
                    jml_peserta_mk = pilihan.jumlah_peserta if pilihan.jumlah_peserta is not None else data.jumlah_peserta
                    if jml_peserta_mk < tipe_row["min_peserta"] or jml_peserta_mk > tipe_row["maks_peserta"]:
                        raise HTTPException(
                            status_code=400,
                            detail=(
                                f"Jumlah peserta {jml_peserta_mk} untuk mata kuliah {pilihan.kode_mk} "
                                f"tidak sesuai paket {tipe_row['nama_tipe']} ({tipe_row['min_peserta']} sampai {tipe_row['maks_peserta']} orang)"
                            ),
                        )
                    paket_matkul = conn.execute(
                        """SELECT jumlah_sesi, maks_materi FROM paket_sesi
                           WHERE paket_sesi_id = %s""",
                        (pilihan.paket_sesi_id,),
                    ).fetchone()
                    if not paket_matkul:
                        raise HTTPException(status_code=400, detail="Paket sesi tidak ditemukan")
                    jumlah_materi = paket_matkul["maks_materi"]
                    if len(pilihan.modul_ids) != jumlah_materi:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Pilih tepat {jumlah_materi} materi untuk mata kuliah {pilihan.kode_mk}",
                        )
                    modul = conn.execute(
                        """SELECT modul_id, kode_mk FROM modul
                           WHERE modul_id = ANY(%s)""",
                        (pilihan.modul_ids,),
                    ).fetchall()
                    if len(modul) != len(pilihan.modul_ids) or any(
                        item["kode_mk"] != pilihan.kode_mk for item in modul
                    ):
                        raise HTTPException(
                            status_code=400,
                            detail=f"Materi tidak sesuai dengan mata kuliah {pilihan.kode_mk}",
                        )
                    tutor = conn.execute(
                        """SELECT 1 FROM tutor t
                           JOIN tutor_matkul tm ON tm.tutor_nim = t.nim
                           WHERE t.nim = %s AND t.aktif AND tm.kode_mk = %s""",
                        (pilihan.tutor_nim, pilihan.kode_mk),
                    ).fetchone()
                    if not tutor:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Tutor tidak aktif atau tidak mengajar mata kuliah {pilihan.kode_mk}",
                        )

                first_tipe_id = data.pilihan_matkul[0].tipe_paket_id or data.tipe_paket_id
                first_package_id = data.pilihan_matkul[0].paket_sesi_id
                first_tutor_nim = (
                    data.pilihan_matkul[0].tutor_nim
                    if len(data.pilihan_matkul) == 1
                    else None
                )
                paket = conn.execute(
                    "SELECT jumlah_sesi, maks_materi FROM paket_sesi WHERE paket_sesi_id = %s",
                    (first_package_id,),
                ).fetchone()
            else:
                first_tipe_id = data.tipe_paket_id
                paket = conn.execute(
                    "SELECT jumlah_sesi, maks_materi FROM paket_sesi WHERE paket_sesi_id = %s",
                    (data.paket_sesi_id,),
                ).fetchone()
                if not paket:
                    raise HTTPException(status_code=400, detail="Paket sesi tidak ditemukan")
                jumlah_materi = paket["maks_materi"]
                if len(data.modul_ids) != jumlah_materi:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Pilih tepat {jumlah_materi} materi untuk paket ini",
                    )

            if not paket:
                raise HTTPException(status_code=400, detail="Paket sesi tidak ditemukan")
            if len(data.modul_ids) != len(set(data.modul_ids)):
                raise HTTPException(status_code=400, detail="Pilih materi yang berbeda")
            modul = conn.execute(
                """SELECT modul_id, kode_mk FROM modul
                   WHERE modul_id = ANY(%s)""",
                (data.modul_ids,),
            ).fetchall()
            if len(modul) != len(data.modul_ids):
                raise HTTPException(status_code=400, detail="Satu atau lebih materi tidak tersedia")
            selected_codes = {item["kode_mk"] for item in modul}
            if not selected_codes.issubset(set(data.kode_mk)):
                raise HTTPException(status_code=400, detail="Materi tidak sesuai dengan mata kuliah pilihan")
            kode_mk = sorted(selected_codes)

            kandidat_referral = _kumpulkan_referral_awal(data)
            jumlah_peserta_rencana = max(
                [p.jumlah_peserta if p.jumlah_peserta is not None else data.jumlah_peserta for p in data.pilihan_matkul],
                default=data.jumlah_peserta,
            )
            maks_referral = _batas_maks_referral(jumlah_peserta_rencana)
            if len(kandidat_referral) > maks_referral:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Maksimal {maks_referral} kode referral untuk pendaftaran ini "
                        f"(1 kode per peserta, maksimal {MAKS_REFERRAL_PER_PENDAFTARAN} kode per pendaftaran)"
                    ),
                )
            referral_valid: list[dict] = [
                cek_dan_kunci_referral(conn, kode, lock=True)
                for kode in kandidat_referral
            ]
            kode_referral_bersih: str | None = (
                referral_valid[0]["kode"] if referral_valid else None
            )

            no = conn.execute(
                "SELECT buat_pendaftaran(%s, %s, %s, %s, %s) AS no",
                (
                    pengguna["nim"],
                    first_tipe_id,
                    first_package_id if data.pilihan_matkul else data.paket_sesi_id,
                    first_tutor_nim if data.pilihan_matkul else data.tutor_nim,
                    kode_referral_bersih,
                ),
            ).fetchone()["no"]
            updated = conn.execute(
                """UPDATE pendaftaran SET jumlah_peserta = %s
                   WHERE no_pendaftaran = %s AND nim = %s AND status = 'draft'""",
                (jumlah_peserta_rencana, no, pengguna["nim"]),
            )
            if updated.rowcount != 1:
                raise HTTPException(status_code=409, detail="Pendaftaran tidak dapat disimpan")
            if data.pilihan_matkul:
                for pilihan in data.pilihan_matkul:
                    tipe_id_matkul = pilihan.tipe_paket_id or data.tipe_paket_id
                    jml_mk = pilihan.jumlah_peserta if pilihan.jumlah_peserta is not None else data.jumlah_peserta
                    conn.execute(
                        """INSERT INTO pendaftaran_matkul_paket
                           (no_pendaftaran, kode_mk, tutor_nim, paket_sesi_id,
                            tipe_paket_id, jumlah_peserta, jenis_kelas, lokasi_offline)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (
                            no,
                            pilihan.kode_mk,
                            pilihan.tutor_nim,
                            pilihan.paket_sesi_id,
                            tipe_id_matkul,
                            jml_mk,
                            pilihan.jenis_kelas,
                            pilihan.lokasi_offline,
                        ),
                    )
                    paket_matkul = conn.execute(
                        """SELECT jumlah_sesi, maks_materi FROM paket_sesi
                           WHERE paket_sesi_id = %s""",
                        (pilihan.paket_sesi_id,),
                    ).fetchone()
                    jumlah_materi = paket_matkul["maks_materi"]
                    for index, modul_id in enumerate(pilihan.modul_ids):
                        sesi_ke = index * paket_matkul["jumlah_sesi"] // jumlah_materi + 1
                        conn.execute(
                            """INSERT INTO pendaftaran_modul_per_matkul
                               (no_pendaftaran, kode_mk, sesi_ke, modul_id)
                               VALUES (%s, %s, %s, %s)""",
                            (no, pilihan.kode_mk, sesi_ke, modul_id),
                        )
            else:
                modul_kode_map = {item["modul_id"]: item["kode_mk"] for item in modul}
                for mk_kode in kode_mk:
                    conn.execute(
                        """INSERT INTO pendaftaran_matkul_paket
                           (no_pendaftaran, kode_mk, tutor_nim, paket_sesi_id,
                            tipe_paket_id, jumlah_peserta, jenis_kelas, lokasi_offline)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (
                            no,
                            mk_kode,
                            data.tutor_nim,
                            data.paket_sesi_id,
                            data.tipe_paket_id,
                            data.jumlah_peserta,
                            data.jenis_kelas,
                            data.lokasi_offline,
                        ),
                    )
                for index, modul_id in enumerate(data.modul_ids):
                    sesi_ke = index * paket["jumlah_sesi"] // jumlah_materi + 1
                    conn.execute(
                        """INSERT INTO pendaftaran_modul_per_matkul
                           (no_pendaftaran, kode_mk, sesi_ke, modul_id)
                           VALUES (%s, %s, %s, %s)""",
                        (no, modul_kode_map[modul_id], sesi_ke, modul_id),
                    )
            for item_ref in referral_valid:
                conn.execute(
                    """INSERT INTO pendaftaran_referral (no_pendaftaran, kode_referral, diskon_persen)
                       VALUES (%s, %s, %s)
                       ON CONFLICT (no_pendaftaran, kode_referral) DO NOTHING""",
                    (no, item_ref["kode"], item_ref["diskon_persen"]),
                )
        except psycopg.errors.RaiseException as e:      # aturan bisnis dari database
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        except psycopg.errors.IntegrityError:           # data tidak cocok (id salah, email dobel, dll)
            raise HTTPException(status_code=400, detail="Data tidak valid atau sudah terdaftar")
        ringkasan = conn.execute(
            """SELECT p.no_pendaftaran, p.status,
                      (SELECT pmp.jenis_kelas FROM pendaftaran_matkul_paket pmp
                       WHERE pmp.no_pendaftaran = p.no_pendaftaran ORDER BY pmp.kode_mk LIMIT 1) AS jenis_kelas,
                      p.jumlah_peserta,
                      (SELECT count(*) FROM pendaftaran_matkul_paket WHERE no_pendaftaran = p.no_pendaftaran) AS jumlah_materi
               FROM pendaftaran p WHERE p.no_pendaftaran = %s""",
            (no,),
        ).fetchone()
    return ringkasan

class Sesi(BaseModel):
    tanggal: date
    jam_mulai: time


class Pengajuan(BaseModel):
    sesi: list[Sesi] = Field(default_factory=list)
    sesi_per_matkul: dict[str, list[Sesi]] = Field(default_factory=dict)


@router.post("/pendaftaran/{no}/ajukan")
def ajukan_pendaftaran(no: int, data: Pengajuan, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        pemilik = conn.execute(
            "SELECT nim FROM pendaftaran WHERE no_pendaftaran = %s", (no,)
        ).fetchone()
        if not pemilik or pemilik["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        referrals = _daftar_referral_pendaftaran(conn, no)
        kode_untuk_cek = [item["kode"] for item in referrals]
        for kode_ref in kode_untuk_cek:
            cek_dan_kunci_referral(
                conn,
                kode_ref,
                lock=True,
                kecuali_no=no,
            )
        try:
            registered_codes = {
                row["kode_mk"]
                for row in conn.execute(
                    """SELECT kode_mk FROM pendaftaran_matkul_paket
                       WHERE no_pendaftaran = %s""",
                    (no,),
                ).fetchall()
            }
            if data.sesi_per_matkul:
                if data.sesi:
                    raise HTTPException(
                        status_code=400,
                        detail="Gunakan jadwal per mata kuliah untuk pendaftaran ini",
                    )
                if set(data.sesi_per_matkul) != registered_codes:
                    raise HTTPException(
                        status_code=400,
                        detail="Jadwal harus dipilih untuk setiap mata kuliah dan tidak boleh memuat mata kuliah lain",
                    )
                sesi = [
                    {
                        "kode_mk": kode_mk,
                        "tanggal": item.tanggal.isoformat(),
                        "jam_mulai": item.jam_mulai.isoformat(),
                    }
                    for kode_mk, pilihan in data.sesi_per_matkul.items()
                    for item in pilihan
                ]
            elif data.sesi and len(registered_codes) == 1:
                kode_mk_tunggal = next(iter(registered_codes))
                sesi = [
                    {
                        "kode_mk": kode_mk_tunggal,
                        "tanggal": item.tanggal.isoformat(),
                        "jam_mulai": item.jam_mulai.isoformat(),
                    }
                    for item in data.sesi
                ]
            else:
                raise HTTPException(
                    status_code=400,
                    detail="Jadwal harus dipilih untuk setiap mata kuliah",
                )
            conn.execute(
                "SELECT ajukan_pendaftaran_per_matkul(%s, %s)",
                (no, Jsonb(sesi)),
            )
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        hasil = conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.harga_awal, p.harga_final, p.batas_bayar,
                      (SELECT pr.kode_referral FROM pendaftaran_referral pr
                       WHERE pr.no_pendaftaran = p.no_pendaftaran
                       ORDER BY pr.ditambahkan ASC, pr.kode_referral ASC LIMIT 1) AS kode_referral
               FROM pendaftaran p WHERE p.no_pendaftaran = %s""",
            (no,),
        ).fetchone()
        hasil["kode_referrals"] = _daftar_referral_pendaftaran(conn, no)
        hasil["jadwal"] = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s ORDER BY tanggal, waktu_mulai""",
            (no,),
        ).fetchall()
    return hasil

def _ambil_akses(conn, no: int, nim: str):
    # data pendaftaran + apakah pengguna ini penanggung jawabnya; None kalau bukan pesertanya
    hasil = conn.execute(
        """SELECT p.no_pendaftaran, p.status,
                  first_mk.jenis_kelas,
                  (SELECT MAX(pmp.link_meeting) FROM pendaftaran_matkul_paket pmp
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran AND pmp.link_meeting IS NOT NULL) AS link_meeting,
                  (SELECT string_agg(DISTINCT pmp.lokasi_offline, ', ')
                   FROM pendaftaran_matkul_paket pmp
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.lokasi_offline IS NOT NULL) AS ruangan,
                  p.tanggal_daftar, p.harga_awal, p.harga_final,
                  p.batas_bayar,
                  (SELECT pr.kode_referral FROM pendaftaran_referral pr
                   WHERE pr.no_pendaftaran = p.no_pendaftaran
                   ORDER BY pr.ditambahkan ASC, pr.kode_referral ASC LIMIT 1) AS kode_referral,
                  first_mk.nama_tipe, first_mk.jumlah_sesi, first_mk.mode,
                  first_mk.tutor, (p.nim = %(nim)s) AS penanggung_jawab
           FROM pendaftaran p
           LEFT JOIN LATERAL (
               SELECT pmp.jenis_kelas, tp.nama_tipe, ps.jumlah_sesi, ps.mode, a.nama AS tutor
               FROM pendaftaran_matkul_paket pmp
               JOIN tipe_paket tp ON tp.tipe_paket_id = pmp.tipe_paket_id
               JOIN paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
               LEFT JOIN anggota a ON a.nim = pmp.tutor_nim
               WHERE pmp.no_pendaftaran = p.no_pendaftaran
               ORDER BY pmp.kode_mk
               LIMIT 1
           ) first_mk ON true
           WHERE p.no_pendaftaran = %(no)s
             AND p.nim = %(nim)s""",
        {"no": no, "nim": nim},
    ).fetchone()
    if hasil:
        hasil["detail_matkul"] = _detail_per_matkul(conn, no)
        hasil["kode_referrals"] = _daftar_referral_pendaftaran(conn, no)
        peserta_row = conn.execute(
            "SELECT jumlah_peserta FROM pendaftaran WHERE no_pendaftaran = %s",
            (no,),
        ).fetchone()
        hasil["jumlah_peserta"] = max(1, int(peserta_row["jumlah_peserta"])) if peserta_row else 1
        maks_referral = _batas_maks_referral(hasil["jumlah_peserta"])
        hasil["maks_referral"] = maks_referral
        bukti_terkunci = conn.execute(
            """SELECT 1 FROM bukti_pembayaran
               WHERE no_pendaftaran = %s AND status IN ('menunggu', 'diterima')
               LIMIT 1""",
            (no,),
        ).fetchone()
        hasil["bisa_dibatalkan"] = (
            hasil["status"] in ("draft", "menunggu_pembayaran")
            and not bukti_terkunci
        )
        hasil["bisa_tambah_referral"] = (
            hasil["status"] in ("draft", "menunggu_pembayaran")
            and not bukti_terkunci
            and len(hasil["kode_referrals"]) < maks_referral
        )
        hasil["sudah_klaim_referral"] = False
    return hasil


def _detail_per_matkul(conn, no: int):
    rows = conn.execute(
        """SELECT pmp.kode_mk, mk.nama_mk, pmp.tutor_nim, a.nama AS tutor,
                  pmp.tipe_paket_id,
                  tp.nama_tipe,
                  ps.mode, ps.jumlah_sesi,
                  pmp.jenis_kelas,
                  pmp.lokasi_offline AS ruangan,
                  pmp.link_meeting,
                  COALESCE(pmp.jumlah_peserta, 1) AS jumlah_peserta,
                  k.tanggal, k.waktu_mulai, k.waktu_selesai, k.status
           FROM pendaftaran_matkul_paket pmp
           JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
           JOIN anggota a ON a.nim = pmp.tutor_nim
           JOIN paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
           JOIN tipe_paket tp ON tp.tipe_paket_id = pmp.tipe_paket_id
           LEFT JOIN ketersediaan_tutor k
             ON k.no_pendaftaran = pmp.no_pendaftaran
            AND k.kode_mk = pmp.kode_mk
            AND k.status IN ('ditahan', 'terpakai')
           WHERE pmp.no_pendaftaran = %s
           ORDER BY pmp.kode_mk, k.tanggal, k.waktu_mulai""",
        (no,),
    ).fetchall()
    by_course: dict[str, dict] = {}
    for row in rows:
        item = by_course.setdefault(row["kode_mk"], {
            "kode_mk": row["kode_mk"],
            "nama_mk": row["nama_mk"],
            "tutor": row["tutor"],
            "tipe_paket_id": row["tipe_paket_id"],
            "nama_tipe": row["nama_tipe"],
            "mode": row["mode"],
            "jumlah_sesi": row["jumlah_sesi"],
            "jenis_kelas": row["jenis_kelas"],
            "ruangan": row["ruangan"],
            "link_meeting": row["link_meeting"],
            "jumlah_peserta": int(row["jumlah_peserta"] or 1),
            "peserta": [],
            "materi": [],
            "jadwal": [],
        })
        if row["tanggal"] is not None:
            item["jadwal"].append({
                "tanggal": row["tanggal"],
                "waktu_mulai": row["waktu_mulai"],
                "waktu_selesai": row["waktu_selesai"],
                "status": row["status"],
            })

    if by_course:
        materi_rows = conn.execute(
            """SELECT pmm.kode_mk, pmm.sesi_ke, pmm.modul_id,
                      COALESCE(m.sub_materi, pmm.modul_id) AS sub_materi
               FROM pendaftaran_modul_per_matkul pmm
               LEFT JOIN modul m ON m.modul_id = pmm.modul_id
               WHERE pmm.no_pendaftaran = %s
               ORDER BY pmm.kode_mk, pmm.sesi_ke, pmm.modul_id""",
            (no,),
        ).fetchall()
        for mrow in materi_rows:
            course_item = by_course.get(mrow["kode_mk"])
            if course_item is not None:
                course_item["materi"].append({
                    "sesi_ke": mrow["sesi_ke"],
                    "modul_id": mrow["modul_id"],
                    "sub_materi": mrow["sub_materi"],
                })

    return list(by_course.values())


@router.get("/pendaftaran/saya")
def pendaftaran_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")          # supaya status yang kedaluwarsa akurat
        rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status,
                      first_mk.jenis_kelas,
                      (SELECT MAX(pmp.link_meeting) FROM pendaftaran_matkul_paket pmp
                       WHERE pmp.no_pendaftaran = p.no_pendaftaran AND pmp.link_meeting IS NOT NULL) AS link_meeting,
                      (SELECT string_agg(DISTINCT pmp.lokasi_offline, ', ')
                       FROM pendaftaran_matkul_paket pmp
                       WHERE pmp.no_pendaftaran = p.no_pendaftaran
                         AND pmp.lokasi_offline IS NOT NULL) AS ruangan,
                      p.tanggal_daftar, p.harga_awal, p.harga_final, p.batas_bayar,
                      (SELECT pr.kode_referral FROM pendaftaran_referral pr
                       WHERE pr.no_pendaftaran = p.no_pendaftaran
                       ORDER BY pr.ditambahkan ASC, pr.kode_referral ASC LIMIT 1) AS kode_referral,
                      first_mk.nama_tipe, first_mk.jumlah_sesi, first_mk.mode, first_mk.tutor,
                      jadwal.ringkasan AS jadwal,
                      p.jumlah_peserta,
                      EXISTS (
                          SELECT 1 FROM bukti_pembayaran bp
                          WHERE bp.no_pendaftaran = p.no_pendaftaran
                            AND bp.status IN ('menunggu', 'diterima')
                      ) AS bukti_terkunci,
                      CASE WHEN p.nim = %(nim)s THEN 'penanggung jawab' ELSE 'peserta' END AS peran
               FROM pendaftaran p
               LEFT JOIN LATERAL (
                   SELECT pmp.jenis_kelas, tp.nama_tipe, ps.jumlah_sesi, ps.mode, a.nama AS tutor
                   FROM pendaftaran_matkul_paket pmp
                   JOIN tipe_paket tp ON tp.tipe_paket_id = pmp.tipe_paket_id
                   JOIN paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
                   LEFT JOIN anggota a ON a.nim = pmp.tutor_nim
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                   ORDER BY pmp.kode_mk
                   LIMIT 1
               ) first_mk ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(
                                     COALESCE(mk.nama_mk || ': ', '') ||
                                     to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                                     to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                                     to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                                     E'\n' ORDER BY k.tanggal, k.waktu_mulai
                          ) AS ringkasan
                          FROM ketersediaan_tutor k
                          LEFT JOIN mata_kuliah mk ON mk.kode_mk = k.kode_mk
                          WHERE k.no_pendaftaran = p.no_pendaftaran AND k.status = 'terpakai'
               ) jadwal ON true
               WHERE p.nim = %(nim)s
               ORDER BY p.no_pendaftaran DESC""",
            {"nim": pengguna["nim"]},
        ).fetchall()
        for item in rows:
            no_reg = item["no_pendaftaran"]
            item["detail_matkul"] = _detail_per_matkul(conn, no_reg)
            item["kode_referrals"] = _daftar_referral_pendaftaran(conn, no_reg)
            item["jumlah_peserta"] = max(1, int(item.get("jumlah_peserta") or 1))
            maks_referral = _batas_maks_referral(item["jumlah_peserta"])
            item["maks_referral"] = maks_referral
            bukti_terkunci = bool(item.pop("bukti_terkunci", False))
            item["bisa_dibatalkan"] = (
                item["status"] in ("draft", "menunggu_pembayaran")
                and not bukti_terkunci
            )
            item["bisa_tambah_referral"] = (
                item["status"] in ("draft", "menunggu_pembayaran")
                and not bukti_terkunci
                and len(item["kode_referrals"]) < maks_referral
            )
            item["sudah_klaim_referral"] = False
        return rows


@router.get("/pendaftaran/{no}")
def detail_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        hasil = _ambil_akses(conn, no, pengguna["nim"])
        if not hasil:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        hasil["peserta"] = conn.execute(
            """SELECT a.nim, a.nama, a.prodi FROM pendaftaran p
               JOIN anggota a ON a.nim = p.nim WHERE p.no_pendaftaran = %s""", (no,)
        ).fetchall()
        hasil["materi"] = conn.execute(
            """SELECT mk.kode_mk, mk.nama_mk FROM pendaftaran_matkul_paket pmp
               JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk WHERE pmp.no_pendaftaran = %s ORDER BY mk.kode_mk""", (no,)
        ).fetchall()
        hasil["jadwal"] = conn.execute(
            """SELECT kode_mk, tanggal, waktu_mulai, waktu_selesai, status FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s ORDER BY tanggal, waktu_mulai""", (no,)
        ).fetchall()
        hasil["modul_per_matkul"] = conn.execute(
            """SELECT kode_mk, sesi_ke, modul_id
               FROM pendaftaran_modul_per_matkul
               WHERE no_pendaftaran = %s
               ORDER BY kode_mk, sesi_ke, modul_id""",
            (no,),
        ).fetchall()
        if hasil["penanggung_jawab"]:        # status pembayaran hanya untuk penanggung jawab
            hasil["bukti"] = conn.execute(
                """SELECT bukti_id, status, catatan_admin, diunggah FROM bukti_pembayaran
                   WHERE no_pendaftaran = %s ORDER BY bukti_id""", (no,)
            ).fetchall()
    return hasil


@router.post("/pendaftaran/{no}/referral")
def tambah_referral_pendaftaran(
    no: int,
    data: PasangReferralPayload,
    pengguna: dict = Depends(pengguna_saat_ini),
):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        reg = conn.execute(
            """SELECT p.no_pendaftaran, p.nim, p.status, p.harga_awal, p.harga_final,
                      p.jumlah_peserta
               FROM pendaftaran p
               WHERE p.no_pendaftaran = %(no)s
               FOR UPDATE""",
            {"no": no},
        ).fetchone()
        if not reg or reg["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        if reg["status"] not in ("draft", "menunggu_pembayaran"):
            raise HTTPException(
                status_code=400,
                detail="Kode referral hanya dapat ditambahkan pada pendaftaran draft atau menunggu pembayaran",
            )

        bukti_terkunci = conn.execute(
            """SELECT 1 FROM bukti_pembayaran
               WHERE no_pendaftaran = %s AND status IN ('menunggu', 'diterima')
               LIMIT 1""",
            (no,),
        ).fetchone()
        if bukti_terkunci:
            raise HTTPException(
                status_code=409,
                detail="Bukti pembayaran sudah dikirim atau disetujui, kode referral tidak dapat ditambahkan",
            )

        jumlah_peserta = max(1, int(reg["jumlah_peserta"] or 1))
        maks_referral = _batas_maks_referral(jumlah_peserta)

        referrals = _daftar_referral_pendaftaran(conn, no)
        if len(referrals) >= maks_referral:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Maksimal {maks_referral} kode referral untuk pendaftaran ini "
                    f"(1 kode per peserta, maksimal {MAKS_REFERRAL_PER_PENDAFTARAN} kode per pendaftaran)"
                ),
            )

        info_kode = cek_dan_kunci_referral(conn, data.kode, lock=True, kecuali_no=no)
        kode_kanonik = info_kode["kode"]
        if any(item["kode"].upper() == kode_kanonik.upper() for item in referrals):
            raise HTTPException(
                status_code=400,
                detail="Kode referral ini sudah digunakan pada pendaftaran ini",
            )

        penanggung_jawab = reg["nim"] == pengguna["nim"]
        nim_peserta: str | None = None if penanggung_jawab else pengguna["nim"]

        conn.execute(
            """INSERT INTO pendaftaran_referral
               (no_pendaftaran, kode_referral, nim_peserta, diskon_persen)
               VALUES (%s, %s, %s, %s)""",
            (no, kode_kanonik, nim_peserta, info_kode["diskon_persen"]),
        )

        referrals_terbaru = _daftar_referral_pendaftaran(conn, no)
        harga_final_baru = reg["harga_final"]
        if reg["status"] == "menunggu_pembayaran" and reg["harga_awal"] is not None:
            harga_final_baru = _hitung_harga_final_per_peserta(
                float(reg["harga_awal"]),
                referrals_terbaru,
                jumlah_peserta,
            )
            conn.execute(
                "UPDATE pendaftaran SET harga_final = %s WHERE no_pendaftaran = %s",
                (harga_final_baru, no),
            )

    return {
        "no_pendaftaran": no,
        "kode_referral": referrals_terbaru[0]["kode"] if referrals_terbaru else kode_kanonik,
        "kode_referrals": referrals_terbaru,
        "jumlah_peserta": jumlah_peserta,
        "maks_referral": maks_referral,
        "harga_awal": reg["harga_awal"],
        "harga_final": harga_final_baru,
    }


@router.post("/pendaftaran/{no}/batal")
def batal_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        pemilik = conn.execute(
            "SELECT nim FROM pendaftaran WHERE no_pendaftaran = %s FOR UPDATE",
            (no,),
        ).fetchone()
        if not pemilik or pemilik["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        bukti_terkunci = conn.execute(
            """SELECT 1 FROM bukti_pembayaran
               WHERE no_pendaftaran = %s AND status IN ('menunggu', 'diterima')
               LIMIT 1""",
            (no,),
        ).fetchone()
        if bukti_terkunci:
            raise HTTPException(
                status_code=409,
                detail="Bukti pembayaran sudah dikirim atau disetujui, pendaftaran tidak dapat dibatalkan",
            )
        try:
            conn.execute("SELECT batalkan_pendaftaran(%s)", (no,))
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
    return {"no_pendaftaran": no, "status": "batal"}