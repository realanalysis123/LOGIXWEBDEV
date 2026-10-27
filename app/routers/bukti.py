from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.auth import pengguna_saat_ini
from app.db import pool

router = APIRouter(tags=["pembayaran"])

FOLDER = Path("storage")
MAKS_BYTE = 5 * 1024 * 1024
MAKS_BUKTI = 5
FORMAT = [                       # (awal isi file, ekstensi)
    (b"\xff\xd8\xff", ".jpg"),
    (b"\x89PNG\r\n\x1a\n", ".png"),
    (b"%PDF-", ".pdf"),
]


def kenali_format(isi: bytes) -> str | None:
    for awal, ekstensi in FORMAT:
        if isi.startswith(awal):
            return ekstensi
    return None


@router.post("/pendaftaran/{no}/bukti", status_code=201)
def unggah_bukti(
    no: int,
    file: UploadFile = File(...),
    pengguna: dict = Depends(pengguna_saat_ini),
):
    isi = file.file.read(MAKS_BYTE + 1)
    if not isi:
        raise HTTPException(status_code=400, detail="File kosong")
    if len(isi) > MAKS_BYTE:
        raise HTTPException(status_code=413, detail="Ukuran file maksimal 5 MB")
    ekstensi = kenali_format(isi)
    if not ekstensi:
        raise HTTPException(status_code=400, detail="Format harus JPG, PNG, atau PDF")

    with pool.connection() as conn:
        p = conn.execute(
            """SELECT nim, status, batas_bayar < now() AS lewat
               FROM pendaftaran WHERE no_pendaftaran = %s FOR UPDATE""",
            (no,),
        ).fetchone()
        if not p or p["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        if p["status"] != "menunggu_pembayaran":
            raise HTTPException(
                status_code=400,
                detail=f"Pendaftaran berstatus {p['status']}, tidak bisa mengunggah bukti")
        if p["lewat"]:
            raise HTTPException(status_code=400, detail="Batas pembayaran sudah lewat")

        jumlah = conn.execute(
            "SELECT count(*) AS n FROM bukti_pembayaran WHERE no_pendaftaran = %s", (no,)
        ).fetchone()["n"]
        if jumlah >= MAKS_BUKTI:
            raise HTTPException(status_code=400, detail="Jumlah unggahan sudah mencapai batas")

        alamat = f"bukti/{no}/{uuid4().hex}{ekstensi}"      # nama dibuat server, bukan dari pengguna
        bukti_id = conn.execute(
            "INSERT INTO bukti_pembayaran (no_pendaftaran, file_path) VALUES (%s, %s) RETURNING bukti_id",
            (no, alamat),
        ).fetchone()["bukti_id"]
        if jumlah == 0:        # perpanjang sekali saja, supaya admin sempat memeriksa
            conn.execute(
                """UPDATE pendaftaran
                   SET batas_bayar = GREATEST(batas_bayar, now() + interval '48 hours')
                   WHERE no_pendaftaran = %s""",
                (no,),
            )
        tujuan = FOLDER / alamat
        tujuan.parent.mkdir(parents=True, exist_ok=True)
        tujuan.write_bytes(isi)
        batas = conn.execute(
            "SELECT batas_bayar FROM pendaftaran WHERE no_pendaftaran = %s", (no,)
        ).fetchone()["batas_bayar"]
    return {"bukti_id": bukti_id, "status": "menunggu", "batas_bayar": batas}