from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException

from app.auth import pengguna_saat_ini
from app.db import pool

router = APIRouter(tags=["kalender"], dependencies=[Depends(pengguna_saat_ini)])
DURASI_SESI = timedelta(hours=2)
JAM_MULAI = range(8, 21)


def pastikan_tutor_aktif(conn, nim: str) -> None:
    ada = conn.execute("SELECT 1 FROM tutor WHERE nim = %s AND aktif", (nim,)).fetchone()
    if not ada:
        raise HTTPException(status_code=404, detail="Tutor tidak ditemukan atau tidak aktif")


def slot_mulai_tersedia(
    tanggal: date,
    pola: list[tuple[time, time]],
    terhalang: list[tuple[time, time]],
    ditutup: bool = False,
) -> list[tuple[time, time]]:
    if ditutup:
        return []

    tersedia = []
    for jam in JAM_MULAI:
        awal = datetime.combine(tanggal, time(jam))
        akhir = awal + DURASI_SESI
        batas = awal
        for mulai, selesai in sorted(pola):
            rentang_mulai = datetime.combine(tanggal, mulai)
            rentang_selesai = datetime.combine(tanggal, selesai)
            if rentang_selesai <= batas:
                continue
            if rentang_mulai > batas:
                break
            batas = max(batas, rentang_selesai)
            if batas >= akhir:
                break
        if batas < akhir:
            continue

        if any(
            awal < datetime.combine(tanggal, selesai)
            and akhir > datetime.combine(tanggal, mulai)
            for mulai, selesai in terhalang
        ):
            continue
        tersedia.append((awal.time(), akhir.time()))
    return tersedia


def _rentang_jam_mulai(slots: list[tuple[time, time]]) -> list[dict[str, time]]:
    jam_mulai = [awal for awal, _ in slots]
    if not jam_mulai:
        return []

    rentang = []
    awal = sebelumnya = jam_mulai[0]
    for jam in jam_mulai[1:]:
        if datetime.combine(date.min, jam) - datetime.combine(date.min, sebelumnya) != timedelta(hours=1):
            rentang.append({"awal": awal, "akhir": sebelumnya})
            awal = jam
        sebelumnya = jam
    rentang.append({"awal": awal, "akhir": sebelumnya})
    return rentang


def _ambil_ketersediaan(conn, nim: str, awal: date, akhir: date):
    conn.execute("SELECT lepas_kedaluwarsa()")
    pola = conn.execute(
        """SELECT hari_ke, waktu_mulai, waktu_selesai
           FROM pola_jadwal_tutor WHERE tutor_nim = %s
           ORDER BY hari_ke, waktu_mulai""",
        (nim,),
    ).fetchall()
    terhalang = conn.execute(
        """SELECT tanggal, waktu_mulai, waktu_selesai, status
           FROM ketersediaan_tutor
           WHERE tutor_nim = %s AND tanggal BETWEEN %s AND %s
             AND status IN ('libur', 'ditahan', 'terpakai')
           ORDER BY tanggal, waktu_mulai""",
        (nim, awal, akhir),
    ).fetchall()
    hari_libur = conn.execute(
        "SELECT tanggal FROM hari_libur WHERE tanggal BETWEEN %s AND %s",
        (awal, akhir),
    ).fetchall()
    pola_harian: dict[int, list[tuple[time, time]]] = {}
    for row in pola:
        pola_harian.setdefault(row["hari_ke"], []).append(
            (row["waktu_mulai"], row["waktu_selesai"])
        )
    terhalang_harian: dict[date, list[tuple[time, time]]] = {}
    jumlah_dipesan: dict[date, int] = {}
    for row in terhalang:
        terhalang_harian.setdefault(row["tanggal"], []).append(
            (row["waktu_mulai"], row["waktu_selesai"])
        )
        if row["status"] in ("ditahan", "terpakai"):
            jumlah_dipesan[row["tanggal"]] = jumlah_dipesan.get(row["tanggal"], 0) + 1
    tanggal_ditutup = {row["tanggal"] for row in hari_libur}
    return pola_harian, terhalang_harian, jumlah_dipesan, tanggal_ditutup


@router.get("/tutor/{nim}/kalender")
def kalender_tanggal(nim: str, awal: date | None = None, akhir: date | None = None):
    awal = awal or date.today()
    akhir = akhir or awal + timedelta(days=27)
    if akhir < awal:
        raise HTTPException(status_code=400, detail="Tanggal akhir lebih awal dari tanggal awal")
    if (akhir - awal).days > 62:
        raise HTTPException(status_code=400, detail="Rentang maksimal 62 hari")
    with pool.connection() as conn:
        pastikan_tutor_aktif(conn, nim)
        pola, terhalang, dipesan, ditutup = _ambil_ketersediaan(conn, nim, awal, akhir)

    hasil = []
    for tanggal in (awal + timedelta(days=i) for i in range((akhir - awal).days + 1)):
        if tanggal < date.today():
            continue
        intervals = pola.get(tanggal.isoweekday(), [])
        slots = slot_mulai_tersedia(
            tanggal, intervals, terhalang.get(tanggal, []),
            tanggal in ditutup or dipesan.get(tanggal, 0) >= 2,
        )
        hasil.append({
            "tanggal": tanggal,
            "total_slot": len(intervals),
            "slot_bebas": len(slots),
            "warna": "hijau" if slots else "merah",
            "rentang_tersedia": _rentang_jam_mulai(slots),
        })
    return hasil


@router.get("/tutor/{nim}/kalender/{tanggal}")
def kalender_jam(nim: str, tanggal: date):
    if tanggal < date.today():
        raise HTTPException(status_code=400, detail="Tanggal sudah lewat")
    with pool.connection() as conn:
        pastikan_tutor_aktif(conn, nim)
        pola, terhalang, dipesan, ditutup = _ambil_ketersediaan(conn, nim, tanggal, tanggal)

    slots = slot_mulai_tersedia(
        tanggal, pola.get(tanggal.isoweekday(), []), terhalang.get(tanggal, []),
        tanggal in ditutup or dipesan.get(tanggal, 0) >= 2,
    )
    return [
        {
            "waktu_mulai": mulai,
            "waktu_selesai": selesai,
            "status": "tersedia",
        }
        for mulai, selesai in slots
    ]