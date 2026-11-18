from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.db import pool

class AuthSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    jwt_secret: str
    jwt_menit: int = 720          # masa berlaku token: 12 jam


auth_settings = AuthSettings()


def buat_hash(password: str) -> str:
    # bcrypt hanya membaca 72 byte pertama, jadi dipotong supaya tidak error
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt()).decode()


def cek_password(password: str, hash_tersimpan: str | None) -> bool:
    if not hash_tersimpan:                      # akun belum diaktifkan
        return False
    try:
        return bcrypt.checkpw(password.encode()[:72], hash_tersimpan.encode())
    except ValueError:                          # hash tidak valid (misalnya 'dummy')
        return False

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from pydantic_settings import BaseSettings, SettingsConfigDict

def buat_token(nim: str) -> str:
    sekarang = datetime.now(timezone.utc)
    isi = {
        "sub": nim,
        "iat": sekarang,
        "exp": sekarang + timedelta(minutes=auth_settings.jwt_menit),
    }
    return jwt.encode(isi, auth_settings.jwt_secret, algorithm="HS256")


def baca_token(token: str) -> str | None:
    try:
        isi = jwt.decode(token, auth_settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:                      # rusak, diubah, atau sudah kedaluwarsa
        return None
    return isi.get("sub")


skema_oauth = OAuth2PasswordBearer(tokenUrl="auth/login")


def ambil_pengguna(nim: str) -> dict | None:
    # peran dihitung dari database setiap kali, bukan dari isi token
    with pool.connection() as conn:
        return conn.execute(
            """SELECT a.nim, a.nama, a.prodi, a.no_hp, a.email, a.is_admin,
                      EXISTS (SELECT 1 FROM tutor t WHERE t.nim = a.nim AND t.aktif) AS is_tutor,
                      EXISTS (SELECT 1 FROM pelanggan p WHERE p.nim = a.nim) AS is_pelanggan
               FROM anggota a WHERE a.nim = %s""",
            (nim,),
        ).fetchone()


def pengguna_saat_ini(token: str = Depends(skema_oauth)) -> dict:
    nim = baca_token(token)
    pengguna = ambil_pengguna(nim) if nim else None
    if not pengguna:
        raise HTTPException(
            status_code=401,
            detail="Token tidak valid atau sudah kedaluwarsa",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return pengguna


def wajib_admin(pengguna: dict = Depends(pengguna_saat_ini)) -> dict:
    if not pengguna["is_admin"]:
        raise HTTPException(status_code=403, detail="Hanya untuk admin")
    return pengguna


def wajib_tutor(pengguna: dict = Depends(pengguna_saat_ini)) -> dict:
    if not pengguna["is_tutor"]:
        raise HTTPException(status_code=403, detail="Hanya untuk tutor")
    return pengguna