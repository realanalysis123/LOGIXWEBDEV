from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException

from app.auth import pengguna_saat_ini
from app.db import pool

router = APIRouter(tags=["kalender"], dependencies=[Depends(pengguna_saat_ini)])


def pastikan_tutor_aktif(conn, nim: str) -> None:
    ada = conn.execute("SELECT 1 FROM tutor WHERE nim = %s AND aktif", (nim,)).fetchone()
    if not ada:
        raise HTTPException(status_code=404, detail="Tutor tidak ditemukan atau tidak aktif")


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
        return conn.execute(
            "SELECT * FROM kalender_tanggal(%s, %s, %s)", (nim, awal, akhir)
        ).fetchall()


@router.get("/tutor/{nim}/kalender/{tanggal}")
def kalender_jam(nim: str, tanggal: date):
    if tanggal < date.today():
        raise HTTPException(status_code=400, detail="Tanggal sudah lewat")
    with pool.connection() as conn:
        pastikan_tutor_aktif(conn, nim)
        return conn.execute(
            "SELECT * FROM kalender_jam(%s, %s)", (nim, tanggal)
        ).fetchall()