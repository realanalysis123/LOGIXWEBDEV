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


def _pastikan_rentang_valid(data: LiburRentang):
    if data.waktu_selesai <= data.waktu_mulai:
        raise HTTPException(
            status_code=400,
            detail="Jam selesai harus setelah jam mulai pada tanggal yang sama",
        )


def _lock_tutor_date(conn, nim: str, tanggal: date):
    conn.execute(
        "SELECT pg_advisory_xact_lock(hashtext(%s), %s)",
        (nim, (tanggal - date(2000, 1, 1)).days),
    )


def _simpan_blok_rentang(conn, nim: str, data: LiburRentang) -> int:
    _lock_tutor_date(conn, nim, data.tanggal)
    rentang_lama = conn.execute(
        """SELECT waktu_mulai, waktu_selesai
           FROM tutor_libur_rentang
           WHERE tutor_nim = %s AND tanggal = %s
             AND waktu_mulai <= %s AND waktu_selesai >= %s
           FOR UPDATE""",
        (nim, data.tanggal, data.waktu_selesai, data.waktu_mulai),
    ).fetchall()
    mulai_gabung = min([data.waktu_mulai, *(row["waktu_mulai"] for row in rentang_lama)])
    selesai_gabung = max([data.waktu_selesai, *(row["waktu_selesai"] for row in rentang_lama)])
    if rentang_lama:
        conn.execute(
            """DELETE FROM tutor_libur_rentang
               WHERE tutor_nim = %s AND tanggal = %s
                 AND waktu_mulai <= %s AND waktu_selesai >= %s""",
            (nim, data.tanggal, data.waktu_selesai, data.waktu_mulai),
        )
    conn.execute(
        """INSERT INTO tutor_libur_rentang
               (tutor_nim, tanggal, waktu_mulai, waktu_selesai)
           VALUES (%s, %s, %s, %s)""",
        (nim, data.tanggal, mulai_gabung, selesai_gabung),
    )
    return 1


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
        blokir = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai
               FROM tutor_libur_rentang
               WHERE tutor_nim = %s AND tanggal BETWEEN %s AND %s
               ORDER BY tanggal, waktu_mulai""",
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
    blokir_harian: dict[date, list[tuple[time, time]]] = {}
    for row in blokir:
        blokir_harian.setdefault(row["tanggal"], []).append(
            (row["waktu_mulai"], row["waktu_selesai"])
        )
    tanggal_global_tutup = {row["tanggal"] for row in tanggal_tutup}
    hasil = []
    for hari in (awal + timedelta(days=i) for i in range((akhir - awal).days + 1)):
        slot = slot_mulai_tersedia(hari, pola_harian.get(hari.isoweekday(), []), [])
        rentang_libur_hari = blokir_harian.get(hari, [])
        daftar_jam = [
            {
                "waktu_mulai": mulai,
                "waktu_selesai": selesai,
                "status": status_slot.get(
                    (hari, mulai),
                    "libur"
                    if any(mulai < akhir_blok and selesai > mulai_blok
                           for mulai_blok, akhir_blok in rentang_libur_hari)
                    else "tersedia",
                ),
            }
            for mulai, selesai in slot
        ]
        hasil.append({
            "tanggal": hari,
            "hari_ditutup_admin": hari in tanggal_global_tutup,
            "ditutup_seharian": any(
                mulai <= time.min and selesai >= time.max
                for mulai, selesai in rentang_libur_hari
            ),
            "rentang_libur": [
                {"awal": mulai, "akhir": selesai}
                for mulai, selesai in rentang_libur_hari
            ],
            "jam": daftar_jam,
        })
    return hasil


@router.post("/rentang")
def tandai_libur_rentang(data: LiburRentang, tutor: dict = Depends(wajib_tutor)):
    _pastikan_rentang_valid(data)
    with pool.connection() as conn:
        jumlah_blok = _simpan_blok_rentang(conn, tutor["nim"], data)
    return {"tanggal": data.tanggal, "jam_diblokir": jumlah_blok}


@router.delete("/rentang")
def buka_libur_rentang(data: LiburRentang, tutor: dict = Depends(wajib_tutor)):
    _pastikan_rentang_valid(data)
    with pool.connection() as conn:
        _lock_tutor_date(conn, tutor["nim"], data.tanggal)
        rentang_lama = conn.execute(
            """SELECT waktu_mulai, waktu_selesai
               FROM tutor_libur_rentang
               WHERE tutor_nim = %s AND tanggal = %s
                 AND waktu_mulai < %s AND waktu_selesai > %s
               FOR UPDATE""",
            (tutor["nim"], data.tanggal, data.waktu_selesai, data.waktu_mulai),
        ).fetchall()
        if not rentang_lama:
            raise HTTPException(
                status_code=404,
                detail="No blocked time overlaps the selected range",
            )
        for rentang in rentang_lama:
            conn.execute(
                """DELETE FROM tutor_libur_rentang
                   WHERE tutor_nim = %s AND tanggal = %s
                     AND waktu_mulai = %s AND waktu_selesai = %s""",
                (tutor["nim"], data.tanggal, rentang["waktu_mulai"], rentang["waktu_selesai"]),
            )
            if rentang["waktu_mulai"] < data.waktu_mulai:
                conn.execute(
                    """INSERT INTO tutor_libur_rentang
                           (tutor_nim, tanggal, waktu_mulai, waktu_selesai)
                       VALUES (%s, %s, %s, %s)""",
                    (tutor["nim"], data.tanggal, rentang["waktu_mulai"], data.waktu_mulai),
                )
            if rentang["waktu_selesai"] > data.waktu_selesai:
                conn.execute(
                    """INSERT INTO tutor_libur_rentang
                           (tutor_nim, tanggal, waktu_mulai, waktu_selesai)
                       VALUES (%s, %s, %s, %s)""",
                    (tutor["nim"], data.tanggal, data.waktu_selesai, rentang["waktu_selesai"]),
                )
    return {"tanggal": data.tanggal, "jam_dibuka": len(rentang_lama)}


@kelas_router.get("/kelas")
def daftar_kelas_tutor(
    tutor: dict = Depends(wajib_tutor),
):
    with pool.connection() as conn:
        rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.harga_final,
                      COALESCE(tutor_paket.jenis_kelas, p.jenis_kelas) AS jenis_kelas,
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
                   FROM pendaftaran_matkul_paket pmp
                   JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.tutor_nim = %(nim)s
               ) mk ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT ps_mk.mode, ', ' ORDER BY ps_mk.mode) AS mode,
                          SUM(ps_mk.jumlah_sesi)::integer AS jumlah_sesi,
                          string_agg(DISTINCT pmp.jenis_kelas, ', ' ORDER BY pmp.jenis_kelas)
                              FILTER (WHERE pmp.jenis_kelas IS NOT NULL) AS jenis_kelas
                   FROM pendaftaran_matkul_paket pmp
                   JOIN paket_sesi ps_mk ON ps_mk.paket_sesi_id = pmp.paket_sesi_id
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.tutor_nim = %(nim)s
               ) tutor_paket ON true
               WHERE p.status IN ('lunas', 'selesai')
                 AND k.tanggal >= CURRENT_DATE
               ORDER BY k.tanggal, k.waktu_mulai, p.no_pendaftaran, a.nama""",
            {"nim": tutor["nim"]},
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
    if data.jam_mulai is None:
        data_rentang = LiburRentang(
            tanggal=data.tanggal,
            waktu_mulai=time.min,
            waktu_selesai=time.max,
        )
        with pool.connection() as conn:
            _simpan_blok_rentang(conn, tutor["nim"], data_rentang)
        return {"ditandai_baru": 1, "total_libur": 1, "sudah_dipesan": 0}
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
        _lock_tutor_date(conn, tutor["nim"], tanggal)
        n = conn.execute(
            "SELECT hapus_libur(%s, %s, %s) AS n", (tutor["nim"], tanggal, jam_mulai)
        ).fetchone()["n"]
        if jam_mulai is None:
            rentang = conn.execute(
                "DELETE FROM tutor_libur_rentang WHERE tutor_nim = %s AND tanggal = %s",
                (tutor["nim"], tanggal),
            )
            n += rentang.rowcount
    return {"dibuka_kembali": n}


@router.get("")
def daftar_libur(tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        return conn.execute(
            """WITH blokir AS (
                   SELECT tanggal, waktu_mulai, waktu_selesai
                   FROM tutor_libur_rentang
                   WHERE tutor_nim = %s AND tanggal >= CURRENT_DATE
                   UNION ALL
                   SELECT tanggal, waktu_mulai, waktu_selesai
                   FROM ketersediaan_tutor
                   WHERE tutor_nim = %s AND status = 'libur' AND tanggal >= CURRENT_DATE
               )
               SELECT tanggal, count(*) AS jumlah_jam,
                      array_agg(
                          to_char(waktu_mulai, 'HH24:MI') || '-' ||
                          to_char(waktu_selesai, 'HH24:MI')
                          ORDER BY waktu_mulai
                      ) AS jam
               FROM blokir
               GROUP BY tanggal ORDER BY tanggal""",
            (tutor["nim"], tutor["nim"]),
        ).fetchall()