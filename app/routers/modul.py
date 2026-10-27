from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from app.auth import pengguna_saat_ini
from app.db import pool
from app.routers.bukti import FOLDER

router = APIRouter(tags=["modul"])


@router.get("/saya/modul")
def modul_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        return conn.execute(
            "SELECT modul_id, kode_mk, nama_mk, sub_materi, format FROM modul_pelanggan(%s)",
            (pengguna["nim"],),
        ).fetchall()


@router.get("/modul/{modul_id}/unduh")
def unduh_modul(modul_id: str, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        m = conn.execute(
            """SELECT m.file_path, m.format FROM modul m
               WHERE m.modul_id = %(id)s
                 AND (%(admin)s OR EXISTS (SELECT 1 FROM modul_pelanggan(%(nim)s) x
                                           WHERE x.modul_id = m.modul_id))""",
            {"id": modul_id, "admin": pengguna["is_admin"], "nim": pengguna["nim"]},
        ).fetchone()
    if not m:
        raise HTTPException(status_code=404, detail="Modul tidak ditemukan atau belum bisa Anda akses")
    lokasi = (FOLDER / m["file_path"]).resolve()
    if FOLDER.resolve() not in lokasi.parents or not lokasi.is_file():
        raise HTTPException(status_code=404, detail="File modul belum tersedia, hubungi admin")
    return FileResponse(lokasi, filename=f"{modul_id}.{m['format']}")