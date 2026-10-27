from datetime import date, time

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth import wajib_tutor
from app.db import pool

router = APIRouter(prefix="/tutor/libur", tags=["tutor"])


class Libur(BaseModel):
    tanggal: date
    jam_mulai: time | None = None      # kosong = seharian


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