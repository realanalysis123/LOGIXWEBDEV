from datetime import date, time, timedelta

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth import wajib_tutor
from app.db import pool
from app.routers.kalender import POLA_OPERASIONAL_DEFAULT, slot_mulai_tersedia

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
           FROM ketersediaan_tutor
           WHERE tutor_nim = %s AND tanggal = %s AND status = 'libur'
             AND waktu_mulai <= %s AND waktu_selesai >= %s
           FOR UPDATE""",
        (nim, data.tanggal, data.waktu_selesai, data.waktu_mulai),
    ).fetchall()
    mulai_gabung = min([data.waktu_mulai, *(row["waktu_mulai"] for row in rentang_lama)])
    selesai_gabung = max([data.waktu_selesai, *(row["waktu_selesai"] for row in rentang_lama)])
    if rentang_lama:
        conn.execute(
            """DELETE FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND tanggal = %s AND status = 'libur'
                 AND waktu_mulai <= %s AND waktu_selesai >= %s""",
            (nim, data.tanggal, data.waktu_selesai, data.waktu_mulai),
        )
    conn.execute(
        """INSERT INTO ketersediaan_tutor
               (tutor_nim, tanggal, waktu_mulai, waktu_selesai, status)
           VALUES (%s, %s, %s, %s, 'libur')""",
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
        tersimpan = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai, status
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND tanggal BETWEEN %s AND %s
                 AND status IN ('libur', 'ditahan', 'terpakai')
               ORDER BY tanggal, waktu_mulai""",
            (tutor["nim"], awal, akhir),
        ).fetchall()
        tanggal_tutup = conn.execute(
            "SELECT tanggal FROM hari_libur WHERE tanggal BETWEEN %s AND %s",
            (awal, akhir),
        ).fetchall()

    status_slot = {
        (row["tanggal"], row["waktu_mulai"]): row["status"]
        for row in tersimpan
        if row["status"] in ("ditahan", "terpakai")
    }
    blokir_harian: dict[date, list[tuple[time, time]]] = {}
    for row in tersimpan:
        if row["status"] == "libur":
            blokir_harian.setdefault(row["tanggal"], []).append(
                (row["waktu_mulai"], row["waktu_selesai"])
            )
    tanggal_global_tutup = {row["tanggal"] for row in tanggal_tutup}
    hasil = []
    for hari in (awal + timedelta(days=i) for i in range((akhir - awal).days + 1)):
        slot = slot_mulai_tersedia(hari, POLA_OPERASIONAL_DEFAULT, [])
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
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND tanggal = %s AND status = 'libur'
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
                """DELETE FROM ketersediaan_tutor
                   WHERE tutor_nim = %s AND tanggal = %s AND status = 'libur'
                     AND waktu_mulai = %s AND waktu_selesai = %s""",
                (tutor["nim"], data.tanggal, rentang["waktu_mulai"], rentang["waktu_selesai"]),
            )
            if rentang["waktu_mulai"] < data.waktu_mulai:
                conn.execute(
                    """INSERT INTO ketersediaan_tutor
                           (tutor_nim, tanggal, waktu_mulai, waktu_selesai, status)
                       VALUES (%s, %s, %s, %s, 'libur')""",
                    (tutor["nim"], data.tanggal, rentang["waktu_mulai"], data.waktu_mulai),
                )
            if rentang["waktu_selesai"] > data.waktu_selesai:
                conn.execute(
                    """INSERT INTO ketersediaan_tutor
                           (tutor_nim, tanggal, waktu_mulai, waktu_selesai, status)
                       VALUES (%s, %s, %s, %s, 'libur')""",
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
                      tutor_paket.jenis_kelas AS jenis_kelas,
                      tutor_paket.mode AS mode,
                      tutor_paket.jumlah_sesi AS jumlah_sesi,
                      tutor_paket.nama_tipe AS nama_tipe,
                      pj.nama AS penanggung_jawab, pj.email AS email_penanggung_jawab,
                      tutor_paket.link_meeting AS link_meeting,
                      tutor_paket.ruangan AS ruangan,
                      pj.nim AS peserta_nim, pj.nama AS peserta_nama, pj.prodi AS peserta_prodi,
                      COALESCE(tutor_paket.jumlah_peserta, p.jumlah_peserta, 1) AS jumlah_peserta,
                      k.tanggal, k.waktu_mulai, k.waktu_selesai,
                      mk.materi,
                      sub_m.rincian_materi
               FROM pendaftaran p
               JOIN anggota pj ON pj.nim = p.nim
               JOIN ketersediaan_tutor k
                 ON k.no_pendaftaran = p.no_pendaftaran
                AND k.tutor_nim = %(nim)s
                AND k.status = 'terpakai'
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT mk.nama_mk, ', ' ORDER BY mk.nama_mk) AS materi
                   FROM pendaftaran_matkul_paket pmp
                   JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.tutor_nim = %(nim)s
               ) mk ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(
                              mk_m.nama_mk || ' (Sesi ' || pmm.sesi_ke || '): ' || COALESCE(m.sub_materi, pmm.modul_id),
                              ' · ' ORDER BY mk_m.nama_mk, pmm.sesi_ke, pmm.modul_id
                          ) AS rincian_materi
                   FROM pendaftaran_modul_per_matkul pmm
                   JOIN pendaftaran_matkul_paket pmp_m
                     ON pmp_m.no_pendaftaran = pmm.no_pendaftaran
                    AND pmp_m.kode_mk = pmm.kode_mk
                   JOIN mata_kuliah mk_m ON mk_m.kode_mk = pmm.kode_mk
                   LEFT JOIN modul m ON m.modul_id = pmm.modul_id
                   WHERE pmm.no_pendaftaran = p.no_pendaftaran
                     AND pmp_m.tutor_nim = %(nim)s
               ) sub_m ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT ps_mk.mode, ', ' ORDER BY ps_mk.mode) AS mode,
                          SUM(ps_mk.jumlah_sesi)::integer AS jumlah_sesi,
                          string_agg(DISTINCT tp_mk.nama_tipe, ', ' ORDER BY tp_mk.nama_tipe) AS nama_tipe,
                          string_agg(DISTINCT pmp.jenis_kelas, ', ' ORDER BY pmp.jenis_kelas)
                              FILTER (WHERE pmp.jenis_kelas IS NOT NULL) AS jenis_kelas,
                          MAX(pmp.link_meeting) FILTER (WHERE pmp.link_meeting IS NOT NULL) AS link_meeting,
                          string_agg(DISTINCT pmp.lokasi_offline, ', ')
                              FILTER (WHERE pmp.lokasi_offline IS NOT NULL) AS ruangan,
                          MAX(pmp.jumlah_peserta)::integer AS jumlah_peserta
                   FROM pendaftaran_matkul_paket pmp
                   JOIN paket_sesi ps_mk ON ps_mk.paket_sesi_id = pmp.paket_sesi_id
                   JOIN tipe_paket tp_mk ON tp_mk.tipe_paket_id = pmp.tipe_paket_id
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.tutor_nim = %(nim)s
               ) tutor_paket ON true
               WHERE p.status IN ('lunas', 'selesai')
                 AND k.tanggal >= CURRENT_DATE
               ORDER BY k.tanggal, k.waktu_mulai, p.no_pendaftaran, pj.nama""",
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
                "rincian_materi": row["rincian_materi"] or "",
                "jumlah_peserta": int(row["jumlah_peserta"] or 1),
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
    return {"dibuka_kembali": n}


@router.get("")
def daftar_libur(tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        return conn.execute(
            """SELECT tanggal, count(*) AS jumlah_jam,
                      array_agg(
                          to_char(waktu_mulai, 'HH24:MI') || '-' ||
                          to_char(waktu_selesai, 'HH24:MI')
                          ORDER BY waktu_mulai
                      ) AS jam
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s AND status = 'libur' AND tanggal >= CURRENT_DATE
               GROUP BY tanggal ORDER BY tanggal""",
            (tutor["nim"],),
        ).fetchall()