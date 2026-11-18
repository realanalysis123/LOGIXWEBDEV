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
    # Return tutors who teach at least one selected course; the UI selects per course.
    kode = sorted(set(kode_mk))
    with pool.connection() as conn:
        return conn.execute(
            """SELECT a.nim, a.nama, a.prodi,
                      COALESCE((SELECT array_agg(tm.kode_mk ORDER BY tm.kode_mk)
                                FROM tutor_matkul tm WHERE tm.tutor_nim = t.nim),
                               '{}') AS mata_kuliah,
                      CASE WHEN t.foto_path IS NULL THEN NULL
                           ELSE '/media/tutor-photos/' || t.foto_path
                      END AS foto_url,
                      t.deskripsi_singkat AS deskripsi,
                      COALESCE((SELECT array_agg(tp.teks ORDER BY tp.urutan, tp.id)
                                FROM tutor_pencapaian tp WHERE tp.tutor_nim = t.nim),
                               '{}') AS pencapaian
               FROM tutor t JOIN anggota a ON a.nim = t.nim
               WHERE t.aktif
                 AND (%(n)s = 0 OR EXISTS (
                     SELECT 1 FROM tutor_matkul tm
                     WHERE tm.tutor_nim = t.nim
                       AND tm.kode_mk = ANY(%(kode)s)
                 ))
               ORDER BY a.nama""",
            {"n": len(kode), "kode": kode},
        ).fetchall()