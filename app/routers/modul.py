from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse

from app.auth import pengguna_saat_ini
from app.db import pool
from app.routers.bukti import FOLDER

router = APIRouter(tags=["modul"])


@router.get("/modul/katalog")
def katalog_modul(
    kode_mk: list[str] = Query(default=[]),
    pengguna: dict = Depends(pengguna_saat_ini),
):
    if not pengguna["is_pelanggan"]:
        raise HTTPException(status_code=403, detail="Hanya untuk pelanggan")
    if not kode_mk:
        return []
    with pool.connection() as conn:
        return conn.execute(
            """SELECT m.modul_id, m.kode_mk, mk.nama_mk, m.sub_materi, m.format
               FROM modul m
               JOIN mata_kuliah mk ON mk.kode_mk = m.kode_mk
               WHERE m.kode_mk = ANY(%s)
               ORDER BY m.kode_mk, m.modul_id""",
            (kode_mk,),
        ).fetchall()


@router.get("/saya/modul")
def modul_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        if pengguna["is_tutor"]:
            return conn.execute(
                """SELECT m.modul_id, m.kode_mk, mk.nama_mk, m.sub_materi, m.format
                   FROM tutor_matkul tm
                   JOIN modul m ON m.kode_mk = tm.kode_mk
                   JOIN mata_kuliah mk ON mk.kode_mk = m.kode_mk
                   WHERE tm.tutor_nim = %s
                   ORDER BY m.kode_mk, m.modul_id""",
                (pengguna["nim"],),
            ).fetchall()
        return conn.execute(
            """SELECT x.modul_id, x.kode_mk, x.nama_mk, x.sub_materi, x.format
               FROM modul_pelanggan(%(nim)s) x
               WHERE EXISTS (
                   SELECT 1
                   FROM pendaftaran p
                   JOIN pendaftaran_matkul_paket pmp ON pmp.no_pendaftaran = p.no_pendaftaran
                   WHERE p.status IN ('lunas', 'selesai')
                     AND pmp.kode_mk = x.kode_mk
                     AND (p.nim = %(nim)s OR EXISTS (
                         SELECT 1 FROM peserta_pendaftaran pp
                         WHERE pp.no_pendaftaran = p.no_pendaftaran AND pp.nim = %(nim)s
                     ))
                     AND (
                         NOT EXISTS (
                             SELECT 1 FROM pendaftaran_modul_per_matkul selected
                             WHERE selected.no_pendaftaran = p.no_pendaftaran
                               AND selected.kode_mk = pmp.kode_mk
                         )
                         OR EXISTS (
                             SELECT 1 FROM pendaftaran_modul_per_matkul selected
                             WHERE selected.no_pendaftaran = p.no_pendaftaran
                               AND selected.kode_mk = pmp.kode_mk
                               AND selected.modul_id = x.modul_id
                         )
                     )
               )
               ORDER BY x.kode_mk, x.modul_id""",
            {"nim": pengguna["nim"]},
        ).fetchall()


@router.get("/modul/{modul_id}/unduh")
def unduh_modul(modul_id: str, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        m = conn.execute(
            """SELECT m.file_path, m.format FROM modul m
               WHERE m.modul_id = %(id)s
                 AND (
                     %(admin)s OR (
                         (
                             %(tutor)s AND EXISTS (
                                 SELECT 1 FROM tutor_matkul tm
                                 WHERE tm.tutor_nim = %(nim)s
                                   AND tm.kode_mk = m.kode_mk
                             )
                         )
                         OR (
                         EXISTS (
                             SELECT 1 FROM modul_pelanggan(%(nim)s) x
                             WHERE x.modul_id = m.modul_id
                         )
                         AND EXISTS (
                             SELECT 1
                             FROM pendaftaran p
                             JOIN pendaftaran_matkul_paket pmp ON pmp.no_pendaftaran = p.no_pendaftaran
                             WHERE p.status IN ('lunas', 'selesai')
                               AND pmp.kode_mk = m.kode_mk
                               AND (p.nim = %(nim)s OR EXISTS (
                                   SELECT 1 FROM peserta_pendaftaran pp
                                   WHERE pp.no_pendaftaran = p.no_pendaftaran AND pp.nim = %(nim)s
                               ))
                               AND (
                                   NOT EXISTS (
                                       SELECT 1 FROM pendaftaran_modul_per_matkul selected
                                       WHERE selected.no_pendaftaran = p.no_pendaftaran
                                         AND selected.kode_mk = pmp.kode_mk
                                   )
                                   OR EXISTS (
                                       SELECT 1 FROM pendaftaran_modul_per_matkul selected
                                       WHERE selected.no_pendaftaran = p.no_pendaftaran
                                         AND selected.kode_mk = pmp.kode_mk
                                         AND selected.modul_id = m.modul_id
                                   )
                               )
                         )
                         )
                     )
                 )""",
            {
                "id": modul_id,
                "admin": pengguna["is_admin"],
                "tutor": pengguna["is_tutor"],
                "nim": pengguna["nim"],
            },
        ).fetchone()
    if not m:
        raise HTTPException(status_code=404, detail="Modul tidak ditemukan atau belum bisa Anda akses")
    lokasi = (FOLDER / m["file_path"]).resolve()
    if FOLDER.resolve() not in lokasi.parents or not lokasi.is_file():
        raise HTTPException(status_code=404, detail="File modul belum tersedia, hubungi admin")
    return FileResponse(lokasi, filename=f"{modul_id}.{m['format']}")