from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from app.routers.tutor import kelas_router as router_kelas_tutor
from app.routers.tutor import router as router_tutor
from app.routers.tutor_profil import PHOTO_FILENAME, PHOTO_FOLDER, admin_router as router_admin_tutor_profil
from app.routers.tutor_profil import router as router_tutor_profil
from app.storage import read_storage_file, supabase_aktif
from app.db import pool, settings
from app.tugas import buat_penjadwal, kirim_email_job, lepas_kedaluwarsa_job
from app.routers.auth import router as router_auth
from app.routers.katalog import router as router_katalog
from app.routers.kalender import router as router_kalender
from app.routers.pendaftaran import router as router_pendaftaran
from app.routers.bukti import router as router_bukti
from app.routers.admin_bayar import router as router_admin_bayar
from app.routers.admin_kalender import router as router_admin_kalender
from app.routers.modul import router as router_modul
from app.routers.absensi import router as router_absensi
from app.routers.ulasan import router as router_ulasan
from app.routers.referral import router as router_referral
from app.paket import jumlah_materi_paket
@asynccontextmanager
async def lifespan(app: FastAPI):
    if not supabase_aktif():
        try:
            PHOTO_FOLDER.mkdir(parents=True, exist_ok=True)
        except OSError:
            pass
    pool.open(wait=True, timeout=10)
    penjadwal = buat_penjadwal() if settings.tugas_otomatis else None
    if penjadwal:
        penjadwal.start()
    yield
    if penjadwal:
        penjadwal.shutdown(wait=False)
    pool.close()

app = FastAPI(title="LOGIX API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://logix.web.id",
        "https://www.logix.web.id",
        "https://logixwebdev.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
@app.get("/media/tutor-photos/{filename}")
def media_tutor_photo(filename: str):
    if not PHOTO_FILENAME.fullmatch(filename):
        raise HTTPException(status_code=404, detail="Foto tidak ditemukan")
    hasil = read_storage_file(
        PHOTO_FOLDER,
        filename,
        remote_key=f"tutor-photos/{filename}",
    )
    if not hasil:
        raise HTTPException(status_code=404, detail="Foto tidak ditemukan")
    isi, media_type = hasil
    return Response(
        content=isi,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )

app.include_router(router_auth)
app.include_router(router_katalog)
app.include_router(router_kalender)
app.include_router(router_pendaftaran)
app.include_router(router_bukti)
app.include_router(router_admin_bayar)
app.include_router(router_admin_kalender)
app.include_router(router_modul)
app.include_router(router_absensi)
app.include_router(router_ulasan)
app.include_router(router_tutor_profil)
app.include_router(router_admin_tutor_profil)
app.include_router(router_tutor)
app.include_router(router_kelas_tutor)
app.include_router(router_referral)
@app.get("/")
def cek_koneksi():
    with pool.connection() as conn:
        row = conn.execute("SELECT current_database() AS database, now() AS waktu").fetchone()
    return {"status": "hidup", **row}


@app.get("/cron/tugas")
def jalankan_tugas_berkala():
    lepas_kedaluwarsa_job()
    kirim_email_job()
    return {"status": "ok"}


@app.get("/paket")
def daftar_paket():
    with pool.connection() as conn:
        tipe = conn.execute(
            "SELECT tipe_paket_id, nama_tipe, min_peserta, maks_peserta, tarif_per_sesi "
            "FROM tipe_paket WHERE tipe_paket_id <= 4 ORDER BY tipe_paket_id").fetchall()
        sesi = conn.execute(
            "SELECT paket_sesi_id, jumlah_sesi, maks_materi, mode "
            "FROM paket_sesi ORDER BY mode, jumlah_sesi").fetchall()
    return {
        "tipe_paket": tipe,
        "paket_sesi": [
            {
                **item,
                "jumlah_materi": jumlah_materi_paket(item["mode"], item["jumlah_sesi"]),
            }
            for item in sesi
        ],
    }
    