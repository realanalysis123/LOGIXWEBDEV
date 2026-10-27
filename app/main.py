from contextlib import asynccontextmanager

from fastapi import FastAPI
from app.routers.tutor import router as router_tutor
from app.db import pool, settings
from app.tugas import buat_penjadwal
from app.routers.auth import router as router_auth
from app.routers.katalog import router as router_katalog
from app.routers.kalender import router as router_kalender
from app.routers.pendaftaran import router as router_pendaftaran
from app.routers.bukti import router as router_bukti
from app.routers.admin_bayar import router as router_admin_bayar
from app.routers.admin_kalender import router as router_admin_kalender
from app.routers.modul import router as router_modul
@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open(wait=True, timeout=10)
    penjadwal = buat_penjadwal() if settings.tugas_otomatis else None
    if penjadwal:
        penjadwal.start()
    yield
    if penjadwal:
        penjadwal.shutdown(wait=False)
    pool.close()

app = FastAPI(title="LOGIX API", lifespan=lifespan)

app.include_router(router_auth)
app.include_router(router_katalog)
app.include_router(router_kalender)
app.include_router(router_pendaftaran)
app.include_router(router_bukti)
app.include_router(router_admin_bayar)
app.include_router(router_admin_kalender)
app.include_router(router_modul)
@app.get("/")
def cek_koneksi():
    with pool.connection() as conn:
        row = conn.execute("SELECT current_database() AS database, now() AS waktu").fetchone()
    return {"status": "hidup", **row}


@app.get("/paket")
def daftar_paket():
    with pool.connection() as conn:
        tipe = conn.execute(
            "SELECT tipe_paket_id, nama_tipe, min_peserta, maks_peserta, tarif_per_sesi "
            "FROM tipe_paket ORDER BY tipe_paket_id").fetchall()
        sesi = conn.execute(
            "SELECT paket_sesi_id, jumlah_sesi, maks_materi, mode "
            "FROM paket_sesi ORDER BY mode, jumlah_sesi").fetchall()
    return {"tipe_paket": tipe, "paket_sesi": sesi}
    