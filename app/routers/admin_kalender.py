from datetime import date

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import wajib_admin
from app.db import pool

router = APIRouter(prefix="/admin/tutup-tanggal", tags=["admin"], dependencies=[Depends(wajib_admin)])


class Tutup(BaseModel):
    tanggal: date
    keterangan: str = Field(min_length=3, max_length=200)


@router.post("")
def tutup_tanggal(data: Tutup, admin: dict = Depends(wajib_admin)):
    with pool.connection() as conn:
        try:
            conn.execute(
                "SELECT tutup_tanggal(%s, %s, %s)", (admin["nim"], data.tanggal, data.keterangan)
            )
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
    return {"tanggal": data.tanggal, "keterangan": data.keterangan, "status": "ditutup"}


@router.delete("")
def buka_tanggal(tanggal: date, admin: dict = Depends(wajib_admin)):
    with pool.connection() as conn:
        n = conn.execute("SELECT buka_tanggal(%s, %s) AS n", (admin["nim"], tanggal)).fetchone()["n"]
    if not n:
        raise HTTPException(status_code=404, detail="Tanggal itu tidak sedang ditutup")
    return {"tanggal": tanggal, "status": "dibuka kembali"}


@router.get("")
def daftar_tutup():
    with pool.connection() as conn:
        return conn.execute(
            """SELECT h.tanggal, h.keterangan, a.nama AS ditandai_oleh, h.dibuat
               FROM hari_libur h LEFT JOIN anggota a ON a.nim = h.ditandai_oleh
               WHERE h.tanggal >= CURRENT_DATE ORDER BY h.tanggal""",
        ).fetchall()