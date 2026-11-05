from datetime import date, time
from typing import Literal
import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from psycopg.types.json import Jsonb

from app.auth import pengguna_saat_ini
from app.db import pool
from app.paket import jumlah_materi_paket

router = APIRouter(tags=["pendaftaran"])


class PesertaBaru(BaseModel):
    nim: str
    nama: str
    prodi: str
    email: str


class PilihanMataKuliah(BaseModel):
    kode_mk: str
    tutor_nim: str
    paket_sesi_id: int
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
    kode_mk: list[str] = Field(min_length=1)
    modul_ids: list[str] = Field(min_length=1)
    peserta_tambahan: list[PesertaBaru] = Field(default=[], max_length=9)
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
                    paket_matkul = conn.execute(
                        """SELECT jumlah_sesi, mode FROM paket_sesi
                           WHERE paket_sesi_id = %s""",
                        (pilihan.paket_sesi_id,),
                    ).fetchone()
                    if not paket_matkul:
                        raise HTTPException(status_code=400, detail="Paket sesi tidak ditemukan")
                    jumlah_materi = jumlah_materi_paket(
                        paket_matkul["mode"],
                        paket_matkul["jumlah_sesi"],
                    )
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

                first_package_id = data.pilihan_matkul[0].paket_sesi_id
                first_tutor_nim = (
                    data.pilihan_matkul[0].tutor_nim
                    if len(data.pilihan_matkul) == 1
                    else None
                )
                paket = conn.execute(
                    "SELECT jumlah_sesi, mode FROM paket_sesi WHERE paket_sesi_id = %s",
                    (first_package_id,),
                ).fetchone()
            else:
                paket = conn.execute(
                    "SELECT jumlah_sesi, mode FROM paket_sesi WHERE paket_sesi_id = %s",
                    (data.paket_sesi_id,),
                ).fetchone()
                if not paket:
                    raise HTTPException(status_code=400, detail="Paket sesi tidak ditemukan")
                jumlah_materi = jumlah_materi_paket(paket["mode"], paket["jumlah_sesi"])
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

            no = conn.execute(
                "SELECT buat_pendaftaran(%s, %s, %s, %s, %s) AS no",
                (
                    pengguna["nim"],
                    data.tipe_paket_id,
                    first_package_id if data.pilihan_matkul else data.paket_sesi_id,
                    first_tutor_nim if data.pilihan_matkul else data.tutor_nim,
                    data.kode_referral,
                ),
            ).fetchone()["no"]
            updated = conn.execute(
                """UPDATE pendaftaran SET jenis_kelas = %s, lokasi_offline = %s
                   WHERE no_pendaftaran = %s AND nim = %s AND status = 'draft'""",
                (data.jenis_kelas, data.lokasi_offline, no, pengguna["nim"]),
            )
            if updated.rowcount != 1:
                raise HTTPException(status_code=409, detail="Jenis kelas tidak dapat disimpan")
            if data.pilihan_matkul:
                for pilihan in data.pilihan_matkul:
                    conn.execute(
                        """INSERT INTO pendaftaran_matkul_paket
                           (no_pendaftaran, kode_mk, tutor_nim, paket_sesi_id,
                            jenis_kelas, lokasi_offline)
                           VALUES (%s, %s, %s, %s, %s, %s)""",
                        (
                            no,
                            pilihan.kode_mk,
                            pilihan.tutor_nim,
                            pilihan.paket_sesi_id,
                            pilihan.jenis_kelas,
                            pilihan.lokasi_offline,
                        ),
                    )
                    conn.execute(
                        """INSERT INTO pendaftaran_matkul (no_pendaftaran, kode_mk)
                           VALUES (%s, %s)""",
                        (no, pilihan.kode_mk),
                    )
                    paket_matkul = conn.execute(
                        """SELECT jumlah_sesi, mode FROM paket_sesi
                           WHERE paket_sesi_id = %s""",
                        (pilihan.paket_sesi_id,),
                    ).fetchone()
                    jumlah_materi = jumlah_materi_paket(
                        paket_matkul["mode"],
                        paket_matkul["jumlah_sesi"],
                    )
                    for index, modul_id in enumerate(pilihan.modul_ids):
                        sesi_ke = index * paket_matkul["jumlah_sesi"] // jumlah_materi + 1
                        conn.execute(
                            """INSERT INTO pendaftaran_modul_per_matkul
                               (no_pendaftaran, kode_mk, sesi_ke, modul_id)
                               VALUES (%s, %s, %s, %s)""",
                            (no, pilihan.kode_mk, sesi_ke, modul_id),
                        )
                        conn.execute(
                            """INSERT INTO pendaftaran_modul
                               (no_pendaftaran, sesi_ke, modul_id)
                               VALUES (%s, %s, %s)""",
                            (no, sesi_ke, modul_id),
                        )
            else:
                conn.execute("SELECT pilih_materi(%s, %s)", (no, kode_mk))
                for index, modul_id in enumerate(data.modul_ids):
                    sesi_ke = index * paket["jumlah_sesi"] // jumlah_materi + 1
                    conn.execute(
                        """INSERT INTO pendaftaran_modul (no_pendaftaran, sesi_ke, modul_id)
                           VALUES (%s, %s, %s)""",
                        (no, sesi_ke, modul_id),
                    )
            for p in data.peserta_tambahan:
                conn.execute(
                    "SELECT tambah_peserta(%s, %s, %s, %s, %s)",
                    (no, p.nim, p.nama, p.prodi, p.email),
                )
        except (
            psycopg.errors.UndefinedTable,
            psycopg.errors.UndefinedColumn,
            psycopg.errors.UndefinedFunction,
        ) as e:
            raise HTTPException(
                status_code=503,
                detail="Skema database belum diperbarui. Jalankan migrasi 011 dan 012 sebelum menerima pendaftaran per mata kuliah.",
            ) from e
        except psycopg.errors.RaiseException as e:      # aturan bisnis dari database
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        except psycopg.errors.IntegrityError:           # data tidak cocok (id salah, email dobel, dll)
            raise HTTPException(status_code=400, detail="Data tidak valid atau sudah terdaftar")
        ringkasan = conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.jenis_kelas,
                      (SELECT count(*) FROM peserta_pendaftaran WHERE no_pendaftaran = p.no_pendaftaran) AS jumlah_peserta,
                      (SELECT count(*) FROM pendaftaran_matkul WHERE no_pendaftaran = p.no_pendaftaran) AS jumlah_materi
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
        try:
            has_per_course = conn.execute(
                """SELECT EXISTS (
                       SELECT 1 FROM pendaftaran_matkul_paket WHERE no_pendaftaran = %s
                   ) AS ada""",
                (no,),
            ).fetchone()["ada"]
            if has_per_course:
                registered_codes = {
                    row["kode_mk"]
                    for row in conn.execute(
                        """SELECT kode_mk FROM pendaftaran_matkul_paket
                           WHERE no_pendaftaran = %s""",
                        (no,),
                    ).fetchall()
                }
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
                if data.sesi:
                    raise HTTPException(
                        status_code=400,
                        detail="Gunakan jadwal per mata kuliah untuk pendaftaran ini",
                    )
                conn.execute(
                    "SELECT ajukan_pendaftaran_per_matkul(%s, %s)",
                    (no, Jsonb(sesi)),
                )
            else:
                if data.sesi_per_matkul:
                    raise HTTPException(
                        status_code=400,
                        detail="Pendaftaran ini menggunakan format jadwal lama",
                    )
                conn.execute(
                    "SELECT ajukan_pendaftaran(%s, %s, %s)",
                    (no, [s.tanggal for s in data.sesi], [s.jam_mulai for s in data.sesi]),
                )
        except (psycopg.errors.UndefinedTable, psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedFunction) as e:
            raise HTTPException(
                status_code=503,
                detail="Fitur pendaftaran per mata kuliah belum siap di database. Pastikan migrasi 011 dan 012 telah dijalankan.",
            ) from e
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        hasil = conn.execute(
            """SELECT no_pendaftaran, status, harga_awal, harga_final, batas_bayar
               FROM pendaftaran WHERE no_pendaftaran = %s""",
            (no,),
        ).fetchone()
        hasil["jadwal"] = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s ORDER BY tanggal, waktu_mulai""",
            (no,),
        ).fetchall()
    return hasil

def _ambil_akses(conn, no: int, nim: str):
    # data pendaftaran + apakah pengguna ini penanggung jawabnya; None kalau bukan pesertanya
    hasil = conn.execute(
        """SELECT p.no_pendaftaran, p.status, p.jenis_kelas,
                  ko.link_meeting, kf.ruangan,
                  p.tanggal_daftar, p.harga_awal, p.harga_final,
                  p.batas_bayar, p.kode_referral, tp.nama_tipe, ps.jumlah_sesi, ps.mode,
                  tt.nama AS tutor, (p.nim = %(nim)s) AS penanggung_jawab
           FROM pendaftaran p
           JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
           JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
           LEFT JOIN anggota tt ON tt.nim = p.tutor_nim
           LEFT JOIN kelas_bimbel kb ON kb.no_pendaftaran = p.no_pendaftaran
           LEFT JOIN kelas_online ko ON ko.kelas_id = kb.kelas_id
           LEFT JOIN kelas_offline kf ON kf.kelas_id = kb.kelas_id
           WHERE p.no_pendaftaran = %(no)s
             AND (p.nim = %(nim)s OR EXISTS (SELECT 1 FROM peserta_pendaftaran x
                                             WHERE x.no_pendaftaran = p.no_pendaftaran AND x.nim = %(nim)s))""",
        {"no": no, "nim": nim},
    ).fetchone()
    if hasil:
        hasil["detail_matkul"] = _detail_per_matkul(conn, no)
    return hasil


def _detail_per_matkul(conn, no: int):
    rows = conn.execute(
        """SELECT pmp.kode_mk, mk.nama_mk, pmp.tutor_nim, a.nama AS tutor,
                  ps.mode, ps.jumlah_sesi,
                  pmp.jenis_kelas,
                  COALESCE(pmp.ruangan, pmp.lokasi_offline) AS ruangan,
                  pmp.link_meeting,
                  k.tanggal, k.waktu_mulai, k.waktu_selesai, k.status
           FROM pendaftaran_matkul_paket pmp
           JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
           JOIN anggota a ON a.nim = pmp.tutor_nim
           JOIN paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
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
            "mode": row["mode"],
            "jumlah_sesi": row["jumlah_sesi"],
            "jenis_kelas": row["jenis_kelas"],
            "ruangan": row["ruangan"],
            "link_meeting": row["link_meeting"],
            "jadwal": [],
        })
        if row["tanggal"] is not None:
            item["jadwal"].append({
                "tanggal": row["tanggal"],
                "waktu_mulai": row["waktu_mulai"],
                "waktu_selesai": row["waktu_selesai"],
                "status": row["status"],
            })
    return list(by_course.values())


@router.get("/pendaftaran/saya")
def pendaftaran_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")          # supaya status yang kedaluwarsa akurat
        rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.jenis_kelas,
                      ko.link_meeting, kf.ruangan,
                      p.tanggal_daftar, p.harga_final, p.batas_bayar,
                      tp.nama_tipe, ps.jumlah_sesi, ps.mode, tt.nama AS tutor,
                      jadwal.ringkasan AS jadwal,
                      CASE WHEN p.nim = %(nim)s THEN 'penanggung jawab' ELSE 'peserta' END AS peran
               FROM pendaftaran p
               JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
               JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
               LEFT JOIN anggota tt ON tt.nim = p.tutor_nim
               LEFT JOIN kelas_bimbel kb ON kb.no_pendaftaran = p.no_pendaftaran
               LEFT JOIN kelas_online ko ON ko.kelas_id = kb.kelas_id
               LEFT JOIN kelas_offline kf ON kf.kelas_id = kb.kelas_id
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
               WHERE p.nim = %(nim)s OR EXISTS (SELECT 1 FROM peserta_pendaftaran x
                                                WHERE x.no_pendaftaran = p.no_pendaftaran AND x.nim = %(nim)s)
               ORDER BY p.no_pendaftaran DESC""",
            {"nim": pengguna["nim"]},
        ).fetchall()
        for item in rows:
               item["detail_matkul"] = _detail_per_matkul(conn, item["no_pendaftaran"])
        return rows


@router.get("/pendaftaran/{no}")
def detail_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        hasil = _ambil_akses(conn, no, pengguna["nim"])
        if not hasil:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        hasil["peserta"] = conn.execute(
            """SELECT a.nim, a.nama, a.prodi FROM peserta_pendaftaran pp
               JOIN anggota a ON a.nim = pp.nim WHERE pp.no_pendaftaran = %s ORDER BY a.nama""", (no,)
        ).fetchall()
        hasil["materi"] = conn.execute(
            """SELECT mk.kode_mk, mk.nama_mk FROM pendaftaran_matkul pm
               JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk WHERE pm.no_pendaftaran = %s ORDER BY mk.kode_mk""", (no,)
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


@router.post("/pendaftaran/{no}/batal")
def batal_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        pemilik = conn.execute("SELECT nim FROM pendaftaran WHERE no_pendaftaran = %s", (no,)).fetchone()
        if not pemilik or pemilik["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        try:
            conn.execute("SELECT batalkan_pendaftaran(%s)", (no,))
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
    return {"no_pendaftaran": no, "status": "batal"}