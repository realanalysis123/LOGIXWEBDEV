import hashlib
import hmac
import secrets

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field
import psycopg

from app.auth import auth_settings, buat_hash, buat_token, cek_password, pengguna_saat_ini
from app.db import pool

router = APIRouter(prefix="/auth", tags=["auth"])

MASUKAN_KODE = "Jika email terdaftar, kode pemulihan akan dikirim."
KODE_TIDAK_VALID = "Kode tidak valid atau sudah kedaluwarsa."
MASA_BERLAKU_KODE_MENIT = 15
BATAS_PERCOBAAN_KODE = 5


class PendaftaranAkun(BaseModel):
    nim: str = Field(min_length=1, max_length=15)
    nama: str = Field(min_length=1, max_length=100)
    prodi: str = Field(min_length=1, max_length=100)
    no_hp: str | None = Field(default=None, max_length=25)
    email: str = Field(
        min_length=5,
        max_length=100,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    )
    password: str = Field(min_length=8, max_length=72)


@router.post("/daftar", status_code=201)
def daftar(data: PendaftaranAkun):
    nim = data.nim.strip()
    email = data.email.strip().lower()
    nama = data.nama.strip()
    prodi = data.prodi.strip()
    no_hp = data.no_hp.strip() if data.no_hp else None
    if not nim or not email or not nama or not prodi:
        raise HTTPException(status_code=422, detail="Data pendaftaran tidak boleh kosong")

    try:
        with pool.connection() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (email,))
            sudah_terdaftar = conn.execute(
                """SELECT 1 FROM anggota
                   WHERE nim = %s OR lower(email) = %s
                   LIMIT 1""",
                (nim, email),
            ).fetchone()
            if sudah_terdaftar:
                raise HTTPException(status_code=409, detail="NIM atau email sudah terdaftar")

            conn.execute(
                """INSERT INTO anggota (nim, nama, prodi, no_hp, email, password_hash, is_admin)
                   VALUES (%s, %s, %s, %s, %s, %s, false)""",
                (nim, nama, prodi, no_hp, email, buat_hash(data.password)),
            )
            conn.execute("INSERT INTO pelanggan (nim) VALUES (%s)", (nim,))
    except psycopg.errors.UniqueViolation:
        raise HTTPException(status_code=409, detail="NIM atau email sudah terdaftar")

    return {"message": "Akun pelanggan berhasil dibuat. Silakan login."}


@router.post("/login")
def login(form: OAuth2PasswordRequestForm = Depends()):
    with pool.connection() as conn:
        akun = conn.execute(
            "SELECT nim, password_hash FROM anggota WHERE lower(email) = lower(%s)",
            (form.username,),
        ).fetchone()
    if not akun or not cek_password(form.password, akun["password_hash"]):
        raise HTTPException(status_code=401, detail="Email atau password salah")
    return {"access_token": buat_token(akun["nim"]), "token_type": "bearer"}

@router.get("/saya")
def saya(pengguna: dict = Depends(pengguna_saat_ini)):
    return pengguna

class GantiPassword(BaseModel):
    password_lama: str
    password_baru: str = Field(min_length=8, max_length=72)


@router.post("/ganti-password")
def ganti_password(data: GantiPassword, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        akun = conn.execute(
            "SELECT password_hash FROM anggota WHERE nim = %s", (pengguna["nim"],)
        ).fetchone()
        if not cek_password(data.password_lama, akun["password_hash"]):
            raise HTTPException(status_code=400, detail="Password lama salah")
        if data.password_baru == data.password_lama:
            raise HTTPException(status_code=400, detail="Password baru harus berbeda dari yang lama")
        conn.execute(
            "UPDATE anggota SET password_hash = %s WHERE nim = %s",
            (buat_hash(data.password_baru), pengguna["nim"]),
        )
    return {"status": "password diganti"}


class PermintaanResetPassword(BaseModel):
    email: str = Field(min_length=3, max_length=100)


class ResetPassword(BaseModel):
    email: str = Field(min_length=3, max_length=100)
    kode: str = Field(pattern=r"^[0-9]{6}$")
    password_baru: str = Field(min_length=8, max_length=72)


def _hash_kode(nim: str, kode: str) -> str:
    pesan = f"{nim}:{kode}".encode()
    return hmac.new(auth_settings.jwt_secret.encode(), pesan, hashlib.sha256).hexdigest()


@router.post("/lupa-password")
def minta_kode_reset(data: PermintaanResetPassword):
    email = data.email.strip().lower()
    with pool.connection() as conn:
        akun = conn.execute(
            """SELECT nim, email, nama FROM anggota
               WHERE lower(email) = %s AND password_hash IS NOT NULL
               FOR UPDATE""",
            (email,),
        ).fetchone()
        if akun:
            baru_diminta = conn.execute(
                """SELECT NOT EXISTS (
                       SELECT 1 FROM kode_reset_password
                       WHERE nim = %s AND dibuat > now() - interval '1 minute'
                   ) AS boleh_kirim""",
                (akun["nim"],),
            ).fetchone()["boleh_kirim"]
            if baru_diminta:
                kode = f"{secrets.randbelow(1_000_000):06d}"
                conn.execute(
                    """UPDATE kode_reset_password
                       SET digunakan_pada = now()
                       WHERE nim = %s AND digunakan_pada IS NULL""",
                    (akun["nim"],),
                )
                conn.execute(
                    """INSERT INTO kode_reset_password (nim, kode_hash, kadaluarsa_pada)
                       VALUES (%s, %s, now() + interval '15 minutes')""",
                    (akun["nim"], _hash_kode(akun["nim"], kode)),
                )
                conn.execute(
                    """INSERT INTO notifikasi_email (no_pendaftaran, kepada, subjek, isi)
                       VALUES (NULL, %s, %s, %s)""",
                    (
                        akun["email"],
                        "[LOGIX] Kode reset password",
                        f"Halo {akun['nama']},\n\n"
                        f"Kode untuk mengatur ulang password LOGIX Anda: {kode}\n\n"
                        "Kode berlaku selama 15 menit dan hanya dapat digunakan satu kali. "
                        "Jangan berikan kode ini kepada siapa pun. Jika Anda tidak meminta "
                        "reset password, abaikan email ini.\n\nSalam,\nTim LOGIX",
                    ),
                )
    return {"message": MASUKAN_KODE}


@router.post("/reset-password")
def reset_password(data: ResetPassword):
    email = data.email.strip().lower()
    hasil = None
    with pool.connection() as conn:
        akun = conn.execute(
            """SELECT nim FROM anggota
               WHERE lower(email) = %s AND password_hash IS NOT NULL
               FOR UPDATE""",
            (email,),
        ).fetchone()
        if akun:
            reset = conn.execute(
                """SELECT id, kode_hash, kadaluarsa_pada, percobaan
                   FROM kode_reset_password
                   WHERE nim = %s AND digunakan_pada IS NULL
                   ORDER BY dibuat DESC, id DESC
                   LIMIT 1 FOR UPDATE""",
                (akun["nim"],),
            ).fetchone()
            if reset and reset["percobaan"] < BATAS_PERCOBAAN_KODE:
                if reset["kadaluarsa_pada"] <= conn.execute(
                    "SELECT now() AS sekarang"
                ).fetchone()["sekarang"]:
                    conn.execute(
                        "UPDATE kode_reset_password SET digunakan_pada = now() WHERE id = %s",
                        (reset["id"],),
                    )
                elif not hmac.compare_digest(
                    reset["kode_hash"], _hash_kode(akun["nim"], data.kode)
                ):
                    conn.execute(
                        "UPDATE kode_reset_password SET percobaan = percobaan + 1 WHERE id = %s",
                        (reset["id"],),
                    )
                else:
                    conn.execute(
                        "UPDATE anggota SET password_hash = %s WHERE nim = %s",
                        (buat_hash(data.password_baru), akun["nim"]),
                    )
                    conn.execute(
                        """UPDATE kode_reset_password SET digunakan_pada = now()
                           WHERE nim = %s AND digunakan_pada IS NULL""",
                        (akun["nim"],),
                    )
                    hasil = {"message": "Password berhasil diatur ulang."}
    if hasil:
        return hasil
    raise HTTPException(status_code=400, detail=KODE_TIDAK_VALID)