from fastapi import APIRouter, Depends, Query

from app.auth import pengguna_saat_ini
from app.db import pool

router = APIRouter(tags=["katalog"], dependencies=[Depends(pengguna_saat_ini)])


@router.get("/mata-kuliah")
def daftar_mata_kuliah():
    with pool.connection() as conn:
        return conn.execute(
            "SELECT kode_mk, nama_mk FROM mata_kuliah ORDER BY kode_mk"
        ).fetchall()


@router.get("/tutor")
def daftar_tutor(kode_mk: list[str] = Query(default=[])):
    # kalau kode_mk diisi, hanya tutor yang mengajar SEMUA mata kuliah itu
    kode = sorted(set(kode_mk))
    with pool.connection() as conn:
        return conn.execute(
            """SELECT a.nim, a.nama, a.prodi,
                      COALESCE((SELECT array_agg(tm.kode_mk ORDER BY tm.kode_mk)
                                FROM tutor_matkul tm WHERE tm.tutor_nim = t.nim),
                               '{}') AS mata_kuliah
               FROM tutor t JOIN anggota a ON a.nim = t.nim
               WHERE t.aktif
                 AND (%(n)s = 0 OR (SELECT count(*) FROM tutor_matkul tm
                                    WHERE tm.tutor_nim = t.nim
                                      AND tm.kode_mk = ANY(%(kode)s)) = %(n)s)
               ORDER BY a.nama""",
            {"n": len(kode), "kode": kode},
        ).fetchall()