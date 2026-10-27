from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.auth import wajib_admin
from app.db import pool
from app.routers.bukti import FOLDER

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(wajib_admin)])


@router.get("/bukti")
def daftar_bukti(status: Literal["menunggu", "diterima", "ditolak"] = "menunggu"):
    with pool.connection() as conn:
        return conn.execute(
            """SELECT b.bukti_id, b.no_pendaftaran, b.status, b.diunggah,
                      a.nama AS penanggung_jawab, p.harga_final, p.batas_bayar,
                      p.status AS status_pendaftaran
               FROM bukti_pembayaran b
               JOIN pendaftaran p ON p.no_pendaftaran = b.no_pendaftaran
               JOIN anggota a ON a.nim = p.nim
               WHERE b.status = %s
               ORDER BY b.bukti_id""",
            (status,),
        ).fetchall()


@router.get("/bukti/{bukti_id}/file")
def lihat_bukti(bukti_id: int):
    with pool.connection() as conn:
        b = conn.execute(
            "SELECT file_path FROM bukti_pembayaran WHERE bukti_id = %s", (bukti_id,)
        ).fetchone()
    if not b:
        raise HTTPException(status_code=404, detail="Bukti tidak ditemukan")
    lokasi = FOLDER / b["file_path"]
    if not lokasi.is_file():
        raise HTTPException(status_code=404, detail="File bukti tidak ada di server")
    return FileResponse(lokasi)

class Terima(BaseModel):
    metode: str = Field(default="transfer", min_length=1, max_length=30)


@router.post("/bukti/{bukti_id}/terima")
def terima_bukti(bukti_id: int, data: Terima = Terima(), admin: dict = Depends(wajib_admin)):
    with pool.connection() as conn:
        b = conn.execute(
            "SELECT no_pendaftaran, status FROM bukti_pembayaran WHERE bukti_id = %s FOR UPDATE",
            (bukti_id,),
        ).fetchone()
        if not b:
            raise HTTPException(status_code=404, detail="Bukti tidak ditemukan")
        if b["status"] != "menunggu":
            raise HTTPException(status_code=400, detail=f"Bukti ini sudah berstatus {b['status']}")
        no = b["no_pendaftaran"]
        try:
            kelas_id = conn.execute(
                "SELECT konfirmasi_pembayaran(%s, %s) AS k", (no, data.metode)
            ).fetchone()["k"]
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        conn.execute(
            """UPDATE bukti_pembayaran
               SET status = 'diterima', diperiksa_oleh = %s, diperiksa_pada = now()
               WHERE bukti_id = %s""",
            (admin["nim"], bukti_id),
        )
        conn.execute(
            """UPDATE bukti_pembayaran
               SET status = 'ditolak', catatan_admin = 'Pembayaran sudah dikonfirmasi lewat bukti lain',
                   diperiksa_oleh = %s, diperiksa_pada = now()
               WHERE no_pendaftaran = %s AND status = 'menunggu'""",
            (admin["nim"], no),
        )
        jadwal = conn.execute(
            "SELECT count(*) AS n FROM jadwal WHERE kelas_id = %s", (kelas_id,)
        ).fetchone()["n"]
        email = conn.execute(
            "SELECT count(*) AS n FROM notifikasi_email WHERE no_pendaftaran = %s", (no,)
        ).fetchone()["n"]
    return {"no_pendaftaran": no, "status": "lunas", "kelas_id": kelas_id,
            "jumlah_jadwal": jadwal, "email_diantrikan": email}

class Tolak(BaseModel):
    alasan: str = Field(min_length=5, max_length=300)


@router.post("/bukti/{bukti_id}/tolak")
def tolak_bukti(bukti_id: int, data: Tolak, admin: dict = Depends(wajib_admin)):
    with pool.connection() as conn:
        b = conn.execute(
            "SELECT no_pendaftaran, status FROM bukti_pembayaran WHERE bukti_id = %s FOR UPDATE",
            (bukti_id,),
        ).fetchone()
        if not b:
            raise HTTPException(status_code=404, detail="Bukti tidak ditemukan")
        if b["status"] != "menunggu":
            raise HTTPException(status_code=400, detail=f"Bukti ini sudah berstatus {b['status']}")
        no = b["no_pendaftaran"]
        p = conn.execute(
            """SELECT p.status, p.batas_bayar >= now() AS masih, a.nama, a.email
               FROM pendaftaran p JOIN anggota a ON a.nim = p.nim
               WHERE p.no_pendaftaran = %s FOR UPDATE OF p""",
            (no,),
        ).fetchone()
        if p["status"] != "menunggu_pembayaran":
            raise HTTPException(
                status_code=400,
                detail=f"Pendaftaran berstatus {p['status']}, bukti tidak bisa ditolak")
        conn.execute(
            """UPDATE bukti_pembayaran
               SET status = 'ditolak', catatan_admin = %s, diperiksa_oleh = %s, diperiksa_pada = now()
               WHERE bukti_id = %s""",
            (data.alasan, admin["nim"], bukti_id),
        )
        batas = None
        if p["masih"]:      # beri waktu 24 jam untuk unggah ulang (tidak memperpendek batas yang ada)
            batas = conn.execute(
                """UPDATE pendaftaran
                   SET batas_bayar = GREATEST(batas_bayar, now() + interval '24 hours')
                   WHERE no_pendaftaran = %s RETURNING batas_bayar""",
                (no,),
            ).fetchone()["batas_bayar"]
            lanjut = ("Silakan unggah ulang bukti yang benar sebelum "
                      + batas.strftime("%d-%m-%Y %H:%M") + ".")
        else:
            lanjut = "Batas pembayaran sudah lewat, silakan hubungi admin."
        conn.execute(
            "INSERT INTO notifikasi_email (no_pendaftaran, kepada, subjek, isi) VALUES (%s, %s, %s, %s)",
            (no, p["email"], f"[LOGIX] Bukti pembayaran #{no} belum dapat diterima",
             f"Halo {p['nama']},\n\nBukti pembayaran untuk pendaftaran #{no} belum dapat kami terima.\n"
             f"Alasan: {data.alasan}\n\n{lanjut}\n\nSalam,\nAdmin LOGIX"),
        )
    return {"bukti_id": bukti_id, "no_pendaftaran": no, "status": "ditolak",
            "batas_bayar_baru": batas, "email_diantrikan": True}