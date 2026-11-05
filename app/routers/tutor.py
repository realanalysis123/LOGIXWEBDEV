from datetime import date, time, timedelta

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth import wajib_tutor
from app.db import pool
from app.routers.kalender import slot_mulai_tersedia

router = APIRouter(prefix="/tutor/libur", tags=["tutor"])
kelas_router = APIRouter(prefix="/tutor", tags=["tutor"])


class Libur(BaseModel):
    tanggal: date
    jam_mulai: time | None = None      # kosong = seharian


class LiburRentang(BaseModel):
    tanggal: date
    waktu_mulai: time
    waktu_selesai: time


def _slot_dalam_rentang(conn, nim: str, data: LiburRentang):
    if data.waktu_selesai <= data.waktu_mulai:
        raise HTTPException(
            status_code=400,
            detail="Jam selesai harus setelah jam mulai pada tanggal yang sama",
        )
    pola = conn.execute(
        """SELECT hari_ke, waktu_mulai, waktu_selesai
           FROM pola_jadwal_tutor
           WHERE tutor_nim = %s AND hari_ke = %s
           ORDER BY waktu_mulai""",
        (nim, data.tanggal.isoweekday()),
    ).fetchall()
    pola_hari = [(row["waktu_mulai"], row["waktu_selesai"]) for row in pola]
    jadwal_tersimpan = conn.execute(
        """SELECT waktu_mulai, waktu_selesai
           FROM ketersediaan_tutor
           WHERE tutor_nim = %s AND tanggal = %s
             AND status IN ('libur', 'ditahan', 'terpakai')""",
        (nim, data.tanggal),
    ).fetchall()
    slot = slot_mulai_tersedia(
        data.tanggal,
        pola_hari,
        [(row["waktu_mulai"], row["waktu_selesai"]) for row in jadwal_tersimpan],
    )
    return [
        mulai
        for mulai, selesai in slot
        if mulai >= data.waktu_mulai and selesai <= data.waktu_selesai
    ]


@router.get("/kalender-saya")
def kalender_tutor(
    awal: date,
    akhir: date,
    tutor: dict = Depends(wajib_tutor),
):
    if akhir < awal:
        raise HTTPException(status_code=400, detail="Tanggal akhir lebih awal dari tanggal awal")
    if (akhir - awal).days > 62:
        raise HTTPException(status_code=400, detail="Rentang maksimal 62 hari")

    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        pola = conn.execute(
            """SELECT hari_ke, waktu_mulai, waktu_selesai
               FROM pola_jadwal_tutor
               WHERE tutor_nim = %s
               ORDER BY hari_ke, waktu_mulai""",
            (tutor["nim"],),
        ).fetchall()
        tersimpan = conn.execute(
            """SELECT tanggal, waktu_mulai, status
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND tanggal BETWEEN %s AND %s
                 AND status IN ('libur', 'ditahan', 'terpakai')""",
            (tutor["nim"], awal, akhir),
        ).fetchall()
        tanggal_tutup = conn.execute(
            "SELECT tanggal FROM hari_libur WHERE tanggal BETWEEN %s AND %s",
            (awal, akhir),
        ).fetchall()

    pola_harian: dict[int, list[tuple[time, time]]] = {}
    for row in pola:
        pola_harian.setdefault(row["hari_ke"], []).append(
            (row["waktu_mulai"], row["waktu_selesai"])
        )
    status_slot = {
        (row["tanggal"], row["waktu_mulai"]): row["status"] for row in tersimpan
    }
    tanggal_global_tutup = {row["tanggal"] for row in tanggal_tutup}
    hasil = []
    for hari in (awal + timedelta(days=i) for i in range((akhir - awal).days + 1)):
        slot = slot_mulai_tersedia(hari, pola_harian.get(hari.isoweekday(), []), [])
        daftar_jam = [
            {
                "waktu_mulai": mulai,
                "waktu_selesai": selesai,
                "status": status_slot.get((hari, mulai), "tersedia"),
            }
            for mulai, selesai in slot
        ]
        hasil.append({
            "tanggal": hari,
            "hari_ditutup_admin": hari in tanggal_global_tutup,
            "ditutup_seharian": (
                any(j["status"] == "libur" for j in daftar_jam)
                and all(j["status"] != "tersedia" for j in daftar_jam)
            ),
            "jam": daftar_jam,
        })
    return hasil


@router.post("/rentang")
def tandai_libur_rentang(data: LiburRentang, tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        jam_diblokir = _slot_dalam_rentang(conn, tutor["nim"], data)
        if not jam_diblokir:
            raise HTTPException(
                status_code=400,
                detail="Tidak ada slot sesi yang sepenuhnya berada dalam rentang jam tersebut",
            )
        try:
            for jam_mulai in jam_diblokir:
                conn.execute(
                    "SELECT tandai_libur(%s, %s, %s)",
                    (tutor["nim"], data.tanggal, jam_mulai),
                )
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
    return {"tanggal": data.tanggal, "jam_diblokir": len(jam_diblokir)}


@router.delete("/rentang")
def buka_libur_rentang(data: LiburRentang, tutor: dict = Depends(wajib_tutor)):
    if data.waktu_selesai <= data.waktu_mulai:
        raise HTTPException(
            status_code=400,
            detail="Jam selesai harus setelah jam mulai pada tanggal yang sama",
        )
    with pool.connection() as conn:
        jam_diblokir = conn.execute(
            """SELECT waktu_mulai
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND tanggal = %s AND status = 'libur'
                 AND waktu_mulai >= %s
                 AND waktu_selesai <= %s
               ORDER BY waktu_mulai""",
            (tutor["nim"], data.tanggal, data.waktu_mulai, data.waktu_selesai),
        ).fetchall()
        if not jam_diblokir:
            raise HTTPException(
                status_code=404,
                detail="Tidak ada jam libur dalam rentang yang dipilih",
            )
        for row in jam_diblokir:
            conn.execute(
                "SELECT hapus_libur(%s, %s, %s)",
                (tutor["nim"], data.tanggal, row["waktu_mulai"]),
            )
    return {"tanggal": data.tanggal, "jam_dibuka": len(jam_diblokir)}


@kelas_router.get("/kelas")
def daftar_kelas_tutor(
    tanggal: date | None = None,
    tutor: dict = Depends(wajib_tutor),
):
    with pool.connection() as conn:
        rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.harga_final, p.jenis_kelas,
                      COALESCE(tutor_paket.mode, ps.mode) AS mode,
                      COALESCE(tutor_paket.jumlah_sesi, ps.jumlah_sesi) AS jumlah_sesi,
                      tp.nama_tipe,
                      pj.nama AS penanggung_jawab, pj.email AS email_penanggung_jawab,
                      ko.link_meeting, kf.ruangan,
                      pp.nim AS peserta_nim, a.nama AS peserta_nama, a.prodi AS peserta_prodi,
                      k.tanggal, k.waktu_mulai, k.waktu_selesai,
                      mk.materi
               FROM pendaftaran p
               JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
               JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
               JOIN anggota pj ON pj.nim = p.nim
               LEFT JOIN kelas_bimbel cb ON cb.no_pendaftaran = p.no_pendaftaran
               LEFT JOIN kelas_online ko ON ko.kelas_id = cb.kelas_id
               LEFT JOIN kelas_offline kf ON kf.kelas_id = cb.kelas_id
               JOIN ketersediaan_tutor k
                 ON k.no_pendaftaran = p.no_pendaftaran
                AND k.tutor_nim = %(nim)s
                AND k.status = 'terpakai'
               LEFT JOIN peserta_pendaftaran pp ON pp.no_pendaftaran = p.no_pendaftaran
               LEFT JOIN anggota a ON a.nim = pp.nim
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT mk.nama_mk, ', ' ORDER BY mk.nama_mk) AS materi
                   FROM pendaftaran_matkul pm
                   JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk
                   WHERE pm.no_pendaftaran = p.no_pendaftaran
                     AND (
                       pm.kode_mk IN (
                         SELECT pmp.kode_mk
                         FROM pendaftaran_matkul_paket pmp
                         WHERE pmp.no_pendaftaran = p.no_pendaftaran
                           AND pmp.tutor_nim = %(nim)s
                       )
                       OR (
                         NOT EXISTS (
                           SELECT 1 FROM pendaftaran_matkul_paket pmp
                           WHERE pmp.no_pendaftaran = p.no_pendaftaran
                         )
                         AND p.tutor_nim = %(nim)s
                       )
                     )
               ) mk ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT ps_mk.mode, ', ' ORDER BY ps_mk.mode) AS mode,
                          SUM(ps_mk.jumlah_sesi)::integer AS jumlah_sesi
                   FROM pendaftaran_matkul_paket pmp
                   JOIN paket_sesi ps_mk ON ps_mk.paket_sesi_id = pmp.paket_sesi_id
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.tutor_nim = %(nim)s
               ) tutor_paket ON true
               WHERE p.status IN ('lunas', 'selesai')
                 AND k.tanggal >= CURRENT_DATE
                 AND (%(tanggal)s::date IS NULL OR EXISTS (
                     SELECT 1 FROM ketersediaan_tutor pilihan
                     WHERE pilihan.no_pendaftaran = p.no_pendaftaran
                       AND pilihan.tutor_nim = %(nim)s
                       AND pilihan.status = 'terpakai'
                       AND pilihan.tanggal = %(tanggal)s
                 ))
               ORDER BY k.tanggal, k.waktu_mulai, p.no_pendaftaran, a.nama""",
            {"nim": tutor["nim"], "tanggal": tanggal},
        ).fetchall()

    kelas: dict[int, dict] = {}
    for row in rows:
        key = row["no_pendaftaran"]
        if key not in kelas:
            kelas[key] = {
                "no_pendaftaran": row["no_pendaftaran"],
                "mode": row["mode"],
                "nama_tipe": row["nama_tipe"],
                "jumlah_sesi": row["jumlah_sesi"],
                "status": row["status"],
                "harga_final": row["harga_final"],
                "jenis_kelas": row["jenis_kelas"],
                "link_meeting": row["link_meeting"],
                "ruangan": row["ruangan"],
                "penanggung_jawab": row["penanggung_jawab"],
                "email_penanggung_jawab": row["email_penanggung_jawab"],
                "materi": row["materi"] or "",
                "peserta": {},
                "jadwal": {},
            }
        if row["peserta_nim"]:
            kelas[key]["peserta"][row["peserta_nim"]] = {
                "nim": row["peserta_nim"],
                "nama": row["peserta_nama"],
                "prodi": row["peserta_prodi"],
            }
        kelas[key]["jadwal"][(row["tanggal"], row["waktu_mulai"])] = {
            "tanggal": row["tanggal"],
            "waktu_mulai": row["waktu_mulai"],
            "waktu_selesai": row["waktu_selesai"],
        }
    hasil = []
    for item in kelas.values():
        item["peserta"] = list(item["peserta"].values())
        item["jadwal"] = sorted(
            item["jadwal"].values(),
            key=lambda jadwal: (jadwal["tanggal"], jadwal["waktu_mulai"]),
        )
        hasil.append(item)
    return hasil


def _ringkas(conn, nim: str, tanggal: date, jam: time | None) -> dict:
    return conn.execute(
        """SELECT count(*) FILTER (WHERE status = 'libur') AS libur,
                  count(*) FILTER (WHERE status IN ('ditahan', 'terpakai')) AS dipesan
           FROM ketersediaan_tutor
           WHERE tutor_nim = %(nim)s AND tanggal = %(tgl)s
             AND (%(jam)s::time IS NULL OR waktu_mulai = %(jam)s::time)""",
        {"nim": nim, "tgl": tanggal, "jam": jam},
    ).fetchone()


@router.post("")
def tandai_libur(data: Libur, tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        try:
            baru = conn.execute(
                "SELECT tandai_libur(%s, %s, %s) AS n", (tutor["nim"], data.tanggal, data.jam_mulai)
            ).fetchone()["n"]
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        r = _ringkas(conn, tutor["nim"], data.tanggal, data.jam_mulai)
    hasil = {"ditandai_baru": baru, "total_libur": r["libur"], "sudah_dipesan": r["dipesan"]}
    if r["dipesan"]:
        hasil["catatan"] = ("Ada jam yang sudah dipesan pelanggan dan tidak ikut diliburkan. "
                            "Hubungi admin untuk menjadwalkan ulang.")
    return hasil


@router.delete("")
def hapus_libur(tanggal: date, jam_mulai: time | None = None, tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        n = conn.execute(
            "SELECT hapus_libur(%s, %s, %s) AS n", (tutor["nim"], tanggal, jam_mulai)
        ).fetchone()["n"]
    return {"dibuka_kembali": n}


@router.get("")
def daftar_libur(tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        return conn.execute(
            """SELECT tanggal, count(*) AS jumlah_jam,
                      array_agg(to_char(waktu_mulai, 'HH24:MI') ORDER BY waktu_mulai) AS jam
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND status = 'libur' AND tanggal >= CURRENT_DATE
               GROUP BY tanggal ORDER BY tanggal""",
            (tutor["nim"],),
        ).fetchall()