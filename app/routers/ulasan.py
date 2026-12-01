from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator, model_validator

from app.auth import pengguna_saat_ini, wajib_admin
from app.db import pool

router = APIRouter(tags=["ulasan"])


class UlasanBaru(BaseModel):
    ulasan: str = Field(min_length=10, max_length=1500)
    star_rating: int = Field(ge=1, le=5)

    @field_validator("ulasan", mode="before")
    @classmethod
    def rapikan_ulasan(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value


class KeputusanUlasan(BaseModel):
    nama_tampilan: str | None = Field(default=None, min_length=1, max_length=100)
    ulasan: str | None = Field(default=None, min_length=10, max_length=1500)
    star_rating: int | None = Field(default=None, ge=1, le=5)
    status_review: Literal["menunggu", "diterima", "ditolak"] | None = None
    catatan_admin: str | None = Field(default=None, max_length=500)

    @field_validator("nama_tampilan", "ulasan", "catatan_admin", mode="before")
    @classmethod
    def rapikan_teks(cls, value: str | None) -> str | None:
        return value.strip() or None if isinstance(value, str) else value

    @model_validator(mode="after")
    def pastikan_ada_perubahan(self):
        if not self.model_fields_set:
            raise ValueError("Setidaknya satu perubahan harus dikirim")
        if "nama_tampilan" in self.model_fields_set and not self.nama_tampilan:
            raise ValueError("Nama tampilan tidak boleh kosong")
        if "ulasan" in self.model_fields_set and not self.ulasan:
            raise ValueError("Isi ulasan tidak boleh kosong")
        return self


class TestimoniAdmin(BaseModel):
    nama_tampilan: str = Field(min_length=1, max_length=100)
    ulasan: str = Field(min_length=10, max_length=1500)
    star_rating: int = Field(ge=1, le=5)

    @field_validator("nama_tampilan", "ulasan", mode="before")
    @classmethod
    def rapikan_teks(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value


@router.get("/ulasan")
def ulasan_publik(response: Response):
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    with pool.connection() as conn:
        return conn.execute(
            """SELECT u.ulasan_id,
                      COALESCE(NULLIF(btrim(u.nama_tampilan), ''), a.nama, 'Peserta LOGIX')
                          AS nama_tampilan,
                      u.ulasan, u.star_rating, u.tanggal_ulasan
               FROM ulasan u
               LEFT JOIN anggota a ON a.nim = u.nim
               WHERE u.status_review = 'diterima'
                 AND u.ulasan IS NOT NULL AND btrim(u.ulasan) <> ''
               ORDER BY u.tanggal_ulasan DESC, u.ulasan_id DESC
               LIMIT 12"""
        ).fetchall()


@router.get("/ulasan/saya")
def ulasan_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        return conn.execute(
            """SELECT ulasan_id, nama_tampilan, ulasan, star_rating, tanggal_ulasan,
                      status_review, catatan_admin
               FROM ulasan
               WHERE nim = %s
               ORDER BY tanggal_ulasan DESC, ulasan_id DESC""",
            (pengguna["nim"],),
        ).fetchall()


@router.post("/ulasan", status_code=201)
def buat_ulasan(data: UlasanBaru, pengguna: dict = Depends(pengguna_saat_ini)):
    if not pengguna["is_pelanggan"]:
        raise HTTPException(status_code=403, detail="Hanya pelanggan yang dapat mengirim ulasan")
    with pool.connection() as conn:
        pelanggan = conn.execute(
            "SELECT nim FROM anggota WHERE nim = %s AND is_pelanggan FOR UPDATE",
            (pengguna["nim"],),
        ).fetchone()
        if not pelanggan:
            raise HTTPException(status_code=403, detail="Hanya pelanggan yang dapat mengirim ulasan")
        pending = conn.execute(
            """SELECT 1 FROM ulasan
               WHERE nim = %s AND status_review = 'menunggu'
               LIMIT 1""",
            (pengguna["nim"],),
        ).fetchone()
        if pending:
            raise HTTPException(
                status_code=409,
                detail="Ulasan Anda masih menunggu moderasi",
            )
        return conn.execute(
            """INSERT INTO ulasan (nim, ulasan, star_rating, tanggal_ulasan)
               VALUES (%s, %s, %s, now())
               RETURNING ulasan_id, nama_tampilan, ulasan, star_rating, tanggal_ulasan,
                         status_review, catatan_admin""",
            (pengguna["nim"], data.ulasan, data.star_rating),
        ).fetchone()


@router.get("/admin/ulasan", dependencies=[Depends(wajib_admin)])
def daftar_ulasan_admin(
    status: Literal["menunggu", "diterima", "ditolak"] = Query(default="menunggu"),
):
    with pool.connection() as conn:
        return conn.execute(
            """SELECT u.ulasan_id, u.nim,
                      COALESCE(NULLIF(btrim(u.nama_tampilan), ''), a.nama, 'Testimoni LOGIX') AS nama,
                      u.nama_tampilan, u.ulasan, u.star_rating,
                      u.tanggal_ulasan, u.status_review, u.catatan_admin,
                      u.diperiksa_oleh, u.diperiksa_pada
               FROM ulasan u
               LEFT JOIN anggota a ON a.nim = u.nim
               WHERE u.status_review = %s
               ORDER BY u.tanggal_ulasan, u.ulasan_id""",
            (status,),
        ).fetchall()


@router.post("/admin/ulasan", status_code=201)
def buat_testimoni_admin(
    data: TestimoniAdmin,
    admin: dict = Depends(wajib_admin),
):
    with pool.connection() as conn:
        return conn.execute(
            """INSERT INTO ulasan
                   (nim, nama_tampilan, ulasan, star_rating, status_review)
               VALUES (NULL, %s, %s, %s, 'menunggu')
               RETURNING ulasan_id, nim, nama_tampilan, ulasan, star_rating,
                         nama_tampilan AS nama,
                         tanggal_ulasan, status_review, catatan_admin,
                         diperiksa_oleh, diperiksa_pada""",
            (data.nama_tampilan, data.ulasan, data.star_rating),
        ).fetchone()


@router.patch("/admin/ulasan/{ulasan_id}")
def moderasi_ulasan(
    ulasan_id: int,
    data: KeputusanUlasan,
    admin: dict = Depends(wajib_admin),
):
    with pool.connection() as conn:
        updates: list[str] = []
        params: list = []
        for field in ("nama_tampilan", "ulasan", "star_rating", "status_review", "catatan_admin"):
            if field in data.model_fields_set:
                updates.append(f"{field} = %s")
                params.append(getattr(data, field))
        if "status_review" in data.model_fields_set:
            updates.extend(["diperiksa_oleh = %s", "diperiksa_pada = now()"])
            params.append(admin["nim"])
        params.append(ulasan_id)
        updated = conn.execute(
            f"""UPDATE ulasan SET {', '.join(updates)}
                WHERE ulasan_id = %s
                RETURNING ulasan_id, nim, nama_tampilan, ulasan, star_rating,
                          tanggal_ulasan, status_review, catatan_admin,
                          diperiksa_oleh, diperiksa_pada""",
            params,
        ).fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Ulasan tidak ditemukan")
    return updated


@router.delete("/admin/ulasan/{ulasan_id}")
def hapus_ulasan_admin(
    ulasan_id: int,
    admin: dict = Depends(wajib_admin),
):
    with pool.connection() as conn:
        deleted = conn.execute(
            "DELETE FROM ulasan WHERE ulasan_id = %s RETURNING ulasan_id",
            (ulasan_id,),
        ).fetchone()
        if not deleted:
            raise HTTPException(status_code=404, detail="Ulasan tidak ditemukan")
    return {"ulasan_id": deleted["ulasan_id"], "dihapus": True}

