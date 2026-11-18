from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException

from app.auth import pengguna_saat_ini
from app.db import pool

router = APIRouter(tags=["kalender"], dependencies=[Depends(pengguna_saat_ini)])
DURASI_SESI = timedelta(hours=2)
MULAI_PERTAMA = 8 * 60
MULAI_TERAKHIR = 20 * 60
LANGKAH_MULAI = 1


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
    for menit_mulai in range(MULAI_PERTAMA, MULAI_TERAKHIR + 1, LANGKAH_MULAI):
        jam, menit = divmod(menit_mulai, 60)
        awal = datetime.combine(tanggal, time(jam, menit))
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
        if datetime.combine(date.min, jam) - datetime.combine(date.min, sebelumnya) != timedelta(minutes=LANGKAH_MULAI):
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
    blokir_tutor = conn.execute(
        """SELECT tanggal, waktu_mulai, waktu_selesai
           FROM tutor_libur_rentang
           WHERE tutor_nim = %s AND tanggal BETWEEN %s AND %s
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
    terbooking_harian: dict[date, list[dict[str, time | str]]] = {}
    libur_harian: dict[date, list[dict[str, time | str]]] = {}
    jumlah_dipesan: dict[date, int] = {}
    for row in terhalang:
        terhalang_harian.setdefault(row["tanggal"], []).append(
            (row["waktu_mulai"], row["waktu_selesai"])
        )
        if row["status"] in ("ditahan", "terpakai"):
            jumlah_dipesan[row["tanggal"]] = jumlah_dipesan.get(row["tanggal"], 0) + 1
            terbooking_harian.setdefault(row["tanggal"], []).append(
                {
                    "awal": row["waktu_mulai"],
                    "akhir": row["waktu_selesai"],
                    "status": row["status"],
                }
            )
        elif row["status"] == "libur":
            libur_harian.setdefault(row["tanggal"], []).append(
                {
                    "awal": row["waktu_mulai"],
                    "akhir": row["waktu_selesai"],
                    "status": "libur",
                }
            )
    for row in blokir_tutor:
        terhalang_harian.setdefault(row["tanggal"], []).append(
            (row["waktu_mulai"], row["waktu_selesai"])
        )
        libur_harian.setdefault(row["tanggal"], []).append(
            {
                "awal": row["waktu_mulai"],
                "akhir": row["waktu_selesai"],
                "status": "libur",
            }
        )
    tanggal_ditutup = {row["tanggal"] for row in hari_libur}
    return (
        pola_harian,
        terhalang_harian,
        jumlah_dipesan,
        tanggal_ditutup,
        terbooking_harian,
        libur_harian,
    )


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
        pola, terhalang, dipesan, ditutup, terbooking, libur = _ambil_ketersediaan(
            conn, nim, awal, akhir
        )

    hasil = []
    for tanggal in (awal + timedelta(days=i) for i in range((akhir - awal).days + 1)):
        if tanggal <= date.today():
            continue
        intervals = pola.get(tanggal.isoweekday(), [])
        slots = slot_mulai_tersedia(
            tanggal, intervals, terhalang.get(tanggal, []),
            tanggal in ditutup or dipesan.get(tanggal, 0) >= 2,
        )
        rentang_libur_hari = sorted(
            libur.get(tanggal, []), key=lambda slot: slot["awal"]
        )
        ditutup_seharian = any(
            slot["awal"] <= time.min and slot["akhir"] >= time(23, 59)
            for slot in rentang_libur_hari
        )
        hasil.append({
            "tanggal": tanggal,
            "total_slot": len(intervals),
            "slot_bebas": len(slots),
            "warna": "hijau" if slots else "merah",
            "hari_ditutup_admin": tanggal in ditutup,
            "ditutup_seharian": ditutup_seharian,
            "rentang_tersedia": _rentang_jam_mulai(slots),
            "rentang_terbooking": sorted(
                terbooking.get(tanggal, []), key=lambda slot: slot["awal"]
            ),
            "rentang_libur": [
                {"awal": slot["awal"], "akhir": slot["akhir"]}
                for slot in rentang_libur_hari
                if not (slot["awal"] <= time.min and slot["akhir"] >= time(23, 59))
            ],
        })
    return hasil


@router.get("/tutor/{nim}/kalender/{tanggal}")
def kalender_jam(nim: str, tanggal: date):
    if tanggal <= date.today():
        raise HTTPException(
            status_code=400,
            detail="Pemesanan kelas hanya tersedia mulai satu hari ke depan",
        )
    with pool.connection() as conn:
        pastikan_tutor_aktif(conn, nim)
        pola, terhalang, dipesan, ditutup, _, _ = _ambil_ketersediaan(
            conn, nim, tanggal, tanggal
        )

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