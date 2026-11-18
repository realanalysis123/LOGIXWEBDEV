import re
import secrets
from datetime import datetime
from typing import Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator, model_validator

from app.auth import pengguna_saat_ini, wajib_admin
from app.db import pool

router = APIRouter(tags=["referral"])

ALFABET_KODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
POLA_KODE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,49}$")
MIGRATION_HINT = (
    "Skema kode referral belum diperbarui. Jalankan migrations/021_kode_referral_admin.sql."
)


def normalisasi_kode(nilai: str | None) -> str:
    kode = (nilai or "").strip().upper()
    if not kode:
        raise HTTPException(status_code=400, detail="Kode referral wajib diisi")
    if not POLA_KODE.fullmatch(kode):
        raise HTTPException(
            status_code=400,
            detail="Kode referral harus 3-50 karakter (huruf, angka, '-' atau '_') tanpa spasi",
        )
    return kode


def buat_kode_acak(prefix: str = "LGX") -> str:
    bersih = re.sub(r"[^A-Z0-9]", "", prefix.upper()) or "LGX"
    bersih = bersih[:12]
    acak = "".join(secrets.choice(ALFABET_KODE) for _ in range(6))
    return f"{bersih}-{acak}"


def hitung_terpakai(conn, kode_kanonik: str, kecuali_no: int | None = None) -> int:
    sql = """SELECT COUNT(*) AS jumlah
             FROM pendaftaran p
             WHERE (
                 p.status IN ('menunggu_pembayaran', 'lunas', 'selesai')
                 OR (p.status = 'draft' AND p.tanggal_daftar >= now() - INTERVAL '15 minutes')
             )
               AND (
                   upper(p.kode_referral) = upper(%s)
                   OR EXISTS (
                       SELECT 1 FROM pendaftaran_referral pr
                       WHERE pr.no_pendaftaran = p.no_pendaftaran
                         AND upper(pr.kode_referral) = upper(%s)
                   )
               )"""
    params: list[object] = [kode_kanonik, kode_kanonik]
    if kecuali_no is not None:
        sql += " AND p.no_pendaftaran <> %s"
        params.append(kecuali_no)
    try:
        row = conn.execute(sql, tuple(params)).fetchone()
    except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
        raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e
    return int(row["jumlah"]) if row else 0


def cek_dan_kunci_referral(
    conn,
    raw_kode: str,
    *,
    lock: bool = False,
    kecuali_no: int | None = None,
) -> dict:
    kode = normalisasi_kode(raw_kode)
    conn.execute("SELECT lepas_kedaluwarsa()")
    query = """SELECT kr.kode, kr.diskon_persen, kr.aktif, kr.maks_pemakaian,
                      kr.berlaku_sampai,
                      (kr.berlaku_sampai IS NOT NULL AND now() > kr.berlaku_sampai) AS sudah_kedaluwarsa
               FROM kode_referral kr
               WHERE upper(kr.kode) = %s"""
    if lock:
        query += " FOR UPDATE"
    try:
        row = conn.execute(query, (kode,)).fetchone()
    except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
        raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e

    if not row:
        raise HTTPException(status_code=404, detail="Kode referral tidak ditemukan")
    if not row["aktif"]:
        raise HTTPException(status_code=400, detail="Kode referral sudah tidak aktif")
    if row["sudah_kedaluwarsa"]:
        raise HTTPException(status_code=400, detail="Kode referral sudah kedaluwarsa")

    terpakai = hitung_terpakai(conn, row["kode"], kecuali_no=kecuali_no)
    maks = row["maks_pemakaian"]
    if maks is not None and terpakai >= maks:
        raise HTTPException(status_code=400, detail="Kuota kode referral sudah habis terpakai")

    sisa_kuota = None if maks is None else max(0, maks - terpakai)
    return {
        "valid": True,
        "kode": row["kode"],
        "diskon_persen": float(row["diskon_persen"]),
        "maks_pemakaian": maks,
        "jumlah_terpakai": terpakai,
        "sisa_kuota": sisa_kuota,
        "berlaku_sampai": row["berlaku_sampai"],
    }


class CekReferralPayload(BaseModel):
    kode: str = Field(min_length=1, max_length=50)


class ReferralBaru(BaseModel):
    kode: str | None = Field(default=None, max_length=50)
    diskon_persen: float = Field(default=10, gt=0, le=100)
    maks_pemakaian: int | None = Field(default=1, ge=1, le=1000)
    berlaku_sampai: datetime | None = None
    catatan: str | None = Field(default=None, max_length=200)

    @field_validator("kode", "catatan", mode="before")
    @classmethod
    def rapikan_teks(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            trimmed = value.strip()
            return trimmed or None
        return value


class ReferralBatchBaru(BaseModel):
    jumlah: int = Field(ge=1, le=50)
    prefix: str = Field(default="LGX", min_length=2, max_length=12)
    diskon_persen: float = Field(default=10, gt=0, le=100)
    maks_pemakaian: int | None = Field(default=1, ge=1, le=1000)
    berlaku_sampai: datetime | None = None
    catatan: str | None = Field(default=None, max_length=200)

    @field_validator("prefix", "catatan", mode="before")
    @classmethod
    def rapikan_batch(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            trimmed = value.strip()
            return trimmed or None
        return value


class ReferralUpdate(BaseModel):
    aktif: bool | None = None
    maks_pemakaian: int | None = Field(default=None, ge=1, le=1000)
    berlaku_sampai: datetime | None = None
    catatan: str | None = Field(default=None, max_length=200)

    @field_validator("catatan", mode="before")
    @classmethod
    def rapikan_catatan(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            trimmed = value.strip()
            return trimmed or None
        return value

    @model_validator(mode="after")
    def pastikan_ada_perubahan(self):
        if not self.model_fields_set:
            raise ValueError("Setidaknya satu perubahan harus dikirim")
        return self


@router.post("/referral/cek")
def cek_referral(data: CekReferralPayload, _pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        return cek_dan_kunci_referral(conn, data.kode, lock=False)


def _format_baris_admin(row: dict) -> dict:
    terpakai = int(row["jumlah_terpakai"])
    maks = row["maks_pemakaian"]
    sisa = None if maks is None else max(0, maks - terpakai)
    kedaluwarsa = bool(row["sudah_kedaluwarsa"])
    if not row["aktif"]:
        status_kode = "nonaktif"
    elif kedaluwarsa:
        status_kode = "kedaluwarsa"
    elif maks is not None and terpakai >= maks:
        status_kode = "terpakai"
    else:
        status_kode = "tersedia"
    return {
        "kode": row["kode"],
        "diskon_persen": float(row["diskon_persen"]),
        "aktif": bool(row["aktif"]),
        "maks_pemakaian": maks,
        "jumlah_terpakai": terpakai,
        "sisa_kuota": sisa,
        "kedaluwarsa": kedaluwarsa,
        "status_kode": status_kode,
        "berlaku_sampai": row["berlaku_sampai"],
        "catatan": row["catatan"],
        "dibuat_oleh": row["dibuat_oleh"],
        "nama_pembuat": row["nama_pembuat"],
        "dibuat": row["dibuat"],
        "total_pendaftaran": int(row["total_pendaftaran"]),
        "pemakai_terakhir": (
            {
                "no_pendaftaran": row["pemakai_no"],
                "nama": row["pemakai_nama"],
                "status": row["pemakai_status"],
                "tanggal_daftar": row["pemakai_tanggal"],
            }
            if row["pemakai_no"] is not None
            else None
        ),
    }


@router.get("/admin/referral", dependencies=[Depends(wajib_admin)])
def daftar_referral_admin(
    status: Literal["semua", "tersedia", "terpakai", "nonaktif"] = Query(default="semua"),
    q: str = Query(default="", max_length=50),
):
    kata = f"%{q.strip()}%"
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        try:
            rows = conn.execute(
                """SELECT kr.kode, kr.diskon_persen, kr.aktif, kr.maks_pemakaian,
                          kr.berlaku_sampai, kr.catatan, kr.dibuat_oleh,
                          creator.nama AS nama_pembuat, kr.dibuat,
                          (kr.berlaku_sampai IS NOT NULL AND now() > kr.berlaku_sampai) AS sudah_kedaluwarsa,
                          COALESCE(usage_stats.jumlah_terpakai, 0) AS jumlah_terpakai,
                          COALESCE(usage_stats.total_pendaftaran, 0) AS total_pendaftaran,
                          latest.no_pendaftaran AS pemakai_no,
                          latest.nama_pemesan AS pemakai_nama,
                          latest.status AS pemakai_status,
                          latest.tanggal_daftar AS pemakai_tanggal
                   FROM kode_referral kr
                   LEFT JOIN anggota creator ON creator.nim = kr.dibuat_oleh
                   LEFT JOIN LATERAL (
                       SELECT COUNT(*) FILTER (
                                  WHERE p.status IN ('menunggu_pembayaran', 'lunas', 'selesai')
                                     OR (p.status = 'draft' AND p.tanggal_daftar >= now() - INTERVAL '15 minutes')
                              ) AS jumlah_terpakai,
                              COUNT(*) AS total_pendaftaran
                       FROM pendaftaran p
                       WHERE upper(p.kode_referral) = upper(kr.kode)
                          OR EXISTS (
                              SELECT 1 FROM pendaftaran_referral pr
                              WHERE pr.no_pendaftaran = p.no_pendaftaran
                                AND upper(pr.kode_referral) = upper(kr.kode)
                          )
                   ) usage_stats ON true
                   LEFT JOIN LATERAL (
                       SELECT p.no_pendaftaran, a.nama AS nama_pemesan, p.status, p.tanggal_daftar
                       FROM pendaftaran p
                       JOIN anggota a ON a.nim = p.nim
                       WHERE (
                               upper(p.kode_referral) = upper(kr.kode)
                               OR EXISTS (
                                   SELECT 1 FROM pendaftaran_referral pr
                                   WHERE pr.no_pendaftaran = p.no_pendaftaran
                                     AND upper(pr.kode_referral) = upper(kr.kode)
                               )
                             )
                         AND p.status IN ('menunggu_pembayaran', 'lunas', 'selesai')
                       ORDER BY p.no_pendaftaran DESC
                       LIMIT 1
                   ) latest ON true
                   WHERE (%s = '%%' OR kr.kode ILIKE %s OR COALESCE(kr.catatan, '') ILIKE %s)
                   ORDER BY kr.dibuat DESC NULLS LAST, kr.kode ASC""",
                (kata, kata, kata),
            ).fetchall()
        except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
            raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e

    items = [_format_baris_admin(row) for row in rows]
    if status != "semua":
        if status == "nonaktif":
            items = [item for item in items if item["status_kode"] in {"nonaktif", "kedaluwarsa"}]
        else:
            items = [item for item in items if item["status_kode"] == status]
    return items


@router.post("/admin/referral", status_code=201)
def buat_referral_admin(data: ReferralBaru, admin: dict = Depends(wajib_admin)):
    with pool.connection() as conn:
        try:
            if data.kode:
                kode = normalisasi_kode(data.kode)
            else:
                kode = ""
                for _ in range(10):
                    kandidat = buat_kode_acak("LGX")
                    ada = conn.execute(
                        "SELECT 1 FROM kode_referral WHERE upper(kode) = %s",
                        (kandidat,),
                    ).fetchone()
                    if not ada:
                        kode = kandidat
                        break
                if not kode:
                    raise HTTPException(status_code=500, detail="Gagal membuat kode unik")

            existing = conn.execute(
                "SELECT 1 FROM kode_referral WHERE upper(kode) = %s",
                (kode,),
            ).fetchone()
            if existing:
                raise HTTPException(status_code=409, detail=f"Kode referral {kode} sudah ada")

            row = conn.execute(
                """INSERT INTO kode_referral (
                       kode, diskon_persen, aktif, maks_pemakaian,
                       berlaku_sampai, catatan, dibuat_oleh
                   )
                   VALUES (%s, %s, true, %s, %s, %s, %s)
                   RETURNING kode, diskon_persen, aktif, maks_pemakaian,
                             berlaku_sampai, catatan, dibuat_oleh, dibuat""",
                (
                    kode,
                    data.diskon_persen,
                    data.maks_pemakaian,
                    data.berlaku_sampai,
                    data.catatan,
                    admin["nim"],
                ),
            ).fetchone()
        except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
            raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e
        except psycopg.errors.UniqueViolation as e:
            raise HTTPException(status_code=409, detail="Kode referral sudah ada") from e

    return {
        **row,
        "diskon_persen": float(row["diskon_persen"]),
        "jumlah_terpakai": 0,
        "sisa_kuota": row["maks_pemakaian"],
        "kedaluwarsa": False,
        "status_kode": "tersedia",
        "nama_pembuat": admin["nama"],
        "total_pendaftaran": 0,
        "pemakai_terakhir": None,
    }


@router.post("/admin/referral/batch", status_code=201)
def buat_referral_batch_admin(data: ReferralBatchBaru, admin: dict = Depends(wajib_admin)):
    prefix_bersih = re.sub(r"[^A-Z0-9]", "", data.prefix.upper()) or "LGX"
    dibuat: list[dict] = []
    with pool.connection() as conn:
        try:
            for indeks in range(data.jumlah):
                kode = ""
                for _ in range(15):
                    kandidat = buat_kode_acak(prefix_bersih)
                    ada = conn.execute(
                        "SELECT 1 FROM kode_referral WHERE upper(kode) = %s",
                        (kandidat,),
                    ).fetchone()
                    if not ada:
                        kode = kandidat
                        break
                if not kode:
                    raise HTTPException(status_code=500, detail="Gagal menghasilkan batch kode unik")

                catatan_item = data.catatan
                if catatan_item and data.jumlah > 1:
                    catatan_item = f"{catatan_item} (#{indeks + 1}/{data.jumlah})"

                row = conn.execute(
                    """INSERT INTO kode_referral (
                           kode, diskon_persen, aktif, maks_pemakaian,
                           berlaku_sampai, catatan, dibuat_oleh
                       )
                       VALUES (%s, %s, true, %s, %s, %s, %s)
                       RETURNING kode, diskon_persen, aktif, maks_pemakaian,
                                 berlaku_sampai, catatan, dibuat_oleh, dibuat""",
                    (
                        kode,
                        data.diskon_persen,
                        data.maks_pemakaian,
                        data.berlaku_sampai,
                        catatan_item,
                        admin["nim"],
                    ),
                ).fetchone()
                dibuat.append({
                    **row,
                    "diskon_persen": float(row["diskon_persen"]),
                    "jumlah_terpakai": 0,
                    "sisa_kuota": row["maks_pemakaian"],
                    "kedaluwarsa": False,
                    "status_kode": "tersedia",
                    "nama_pembuat": admin["nama"],
                    "total_pendaftaran": 0,
                    "pemakai_terakhir": None,
                })
        except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
            raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e
    return {"dibuat": len(dibuat), "items": dibuat}


@router.patch("/admin/referral/{kode}", dependencies=[Depends(wajib_admin)])
def ubah_referral_admin(kode: str, data: ReferralUpdate):
    kode_bersih = normalisasi_kode(kode)
    with pool.connection() as conn:
        try:
            existing = conn.execute(
                "SELECT kode FROM kode_referral WHERE upper(kode) = %s FOR UPDATE",
                (kode_bersih,),
            ).fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Kode referral tidak ditemukan")

            kolom: list[str] = []
            nilai: list[object] = []
            if "aktif" in data.model_fields_set and data.aktif is not None:
                kolom.append("aktif = %s")
                nilai.append(data.aktif)
            if "maks_pemakaian" in data.model_fields_set:
                kolom.append("maks_pemakaian = %s")
                nilai.append(data.maks_pemakaian)
            if "berlaku_sampai" in data.model_fields_set:
                kolom.append("berlaku_sampai = %s")
                nilai.append(data.berlaku_sampai)
            if "catatan" in data.model_fields_set:
                kolom.append("catatan = %s")
                nilai.append(data.catatan)

            nilai.append(existing["kode"])
            conn.execute(
                f"UPDATE kode_referral SET {', '.join(kolom)} WHERE kode = %s",
                tuple(nilai),
            )
        except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
            raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e
    return {"kode": existing["kode"], "diperbarui": True}


@router.delete("/admin/referral/{kode}", dependencies=[Depends(wajib_admin)])
def hapus_referral_admin(kode: str):
    kode_bersih = normalisasi_kode(kode)
    with pool.connection() as conn:
        try:
            existing = conn.execute(
                "SELECT kode FROM kode_referral WHERE upper(kode) = %s FOR UPDATE",
                (kode_bersih,),
            ).fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Kode referral tidak ditemukan")

            dipakai = conn.execute(
                """SELECT 1 FROM pendaftaran p
                   WHERE upper(p.kode_referral) = upper(%s)
                      OR EXISTS (
                          SELECT 1 FROM pendaftaran_referral pr
                          WHERE pr.no_pendaftaran = p.no_pendaftaran
                            AND upper(pr.kode_referral) = upper(%s)
                      )
                   LIMIT 1""",
                (existing["kode"], existing["kode"]),
            ).fetchone()
            if dipakai:
                raise HTTPException(
                    status_code=409,
                    detail="Kode referral pernah dipakai di pendaftaran; nonaktifkan saja agar riwayat tetap terjaga",
                )

            conn.execute("DELETE FROM kode_referral WHERE kode = %s", (existing["kode"],))
        except (psycopg.errors.UndefinedColumn, psycopg.errors.UndefinedTable) as e:
            raise HTTPException(status_code=503, detail=MIGRATION_HINT) from e
    return {"kode": existing["kode"], "dihapus": True}
