from io import BytesIO
from pathlib import Path
import re
import warnings
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field, field_validator

from app.auth import wajib_admin, wajib_tutor
from app.db import pool
from app.storage import delete_storage_file, save_storage_file

router = APIRouter(prefix="/tutor", tags=["tutor"])
admin_router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(wajib_admin)],
)

PHOTO_FOLDER = Path(__file__).resolve().parents[2] / "storage" / "tutor-photos"
PHOTO_URL_PREFIX = "/media/tutor-photos/"
MAX_PHOTO_BYTES = 2 * 1024 * 1024
PHOTO_FILENAME = re.compile(r"[0-9a-f]{32}\.webp\Z")
IMAGE_MAGIC = (
    (b"\xff\xd8\xff", "JPEG"),
    (b"\x89PNG\r\n\x1a\n", "PNG"),
)


class ProfilTutorUpdate(BaseModel):
    nama: str = Field(min_length=1, max_length=80)
    prodi: str = Field(min_length=1, max_length=100)
    deskripsi: str | None = Field(default=None, max_length=500)
    pencapaian: list[str] = Field(default_factory=list)

    @field_validator("nama", "prodi", mode="before")
    @classmethod
    def trim_required(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("deskripsi", mode="before")
    @classmethod
    def trim_description(cls, value):
        if isinstance(value, str):
            return value.strip() or None
        return value

    @field_validator("pencapaian", mode="before")
    @classmethod
    def normalize_achievements(cls, value):
        if not isinstance(value, list):
            return value
        achievements = []
        for item in value:
            if isinstance(item, str):
                item = item.strip()
                if not item:
                    continue
                if len(item) > 120:
                    raise ValueError("Setiap pencapaian maksimal 120 karakter")
            achievements.append(item)
        if len(achievements) > 8:
            raise ValueError("Maksimal 8 pencapaian")
        return achievements


def _validate_photo(contents: bytes) -> bytes:
    if not contents:
        raise HTTPException(status_code=400, detail="File kosong")
    if len(contents) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran foto maksimal 2 MB")

    expected_format = next(
        (image_format for magic, image_format in IMAGE_MAGIC if contents.startswith(magic)),
        None,
    )
    if (
        expected_format is None
        and len(contents) >= 12
        and contents.startswith(b"RIFF")
        and contents[8:12] == b"WEBP"
    ):
        expected_format = "WEBP"
    if expected_format is None:
        raise HTTPException(status_code=400, detail="Format foto harus JPEG, PNG, atau WebP")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(contents)) as image:
                if image.format != expected_format:
                    raise HTTPException(
                        status_code=400,
                        detail="Isi foto tidak sesuai dengan signature formatnya",
                    )
                image.verify()
            with Image.open(BytesIO(contents)) as image:
                image.load()
                image = ImageOps.exif_transpose(image)
                mode = "RGBA" if "A" in image.getbands() else "RGB"
                normalized = image.convert(mode)
                cropped = ImageOps.fit(
                    normalized,
                    (512, 512),
                    method=Image.Resampling.LANCZOS,
                    centering=(0.5, 0.5),
                )
                result = BytesIO()
                cropped.save(result, format="WEBP", quality=85, method=6)
                return result.getvalue()
    except HTTPException:
        raise
    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        UnidentifiedImageError,
        OSError,
        ValueError,
    ) as exc:
        raise HTTPException(status_code=400, detail="Isi foto tidak valid atau rusak") from exc


def _filename(foto_path: str | None) -> str | None:
    if foto_path is None:
        return None
    if not PHOTO_FILENAME.fullmatch(foto_path):
        raise RuntimeError("Stored tutor photo path is invalid")
    return foto_path


def _foto_url(foto_path: str | None) -> str | None:
    name = _filename(foto_path)
    return f"{PHOTO_URL_PREFIX}{name}" if name else None


def _hapus_file_foto(foto_path: str | None) -> None:
    name = _filename(foto_path)
    if name:
        delete_storage_file(PHOTO_FOLDER, name, remote_key=f"tutor-photos/{name}")


def _profil(conn, nim: str) -> dict:
    profil = conn.execute(
        """SELECT a.nim, a.nama, a.prodi, t.foto_path,
                  t.deskripsi_singkat AS deskripsi,
                  COALESCE((SELECT array_agg(p.teks ORDER BY p.urutan, p.id)
                            FROM tutor_pencapaian p WHERE p.tutor_nim = t.nim),
                           '{}') AS pencapaian
           FROM anggota a
           JOIN tutor t ON t.nim = a.nim
           WHERE a.nim = %s""",
        (nim,),
    ).fetchone()
    if not profil:
        raise HTTPException(status_code=404, detail="Profil tutor tidak ditemukan")
    return {
        "nim": profil["nim"],
        "nama": profil["nama"],
        "prodi": profil["prodi"],
        "deskripsi": profil["deskripsi"],
        "foto_url": _foto_url(profil["foto_path"]),
        "pencapaian": profil["pencapaian"],
    }


def _simpan_profil(nim: str, data: ProfilTutorUpdate) -> dict:
    with pool.connection() as conn:
        anggota = conn.execute(
            """UPDATE anggota SET nama = %s, prodi = %s
               WHERE nim = %s RETURNING nim""",
            (data.nama, data.prodi, nim),
        ).fetchone()
        tutor = conn.execute(
            """UPDATE tutor
               SET deskripsi_singkat = %s, updated_at = now()
               WHERE nim = %s RETURNING nim""",
            (data.deskripsi, nim),
        ).fetchone()
        if not anggota or not tutor:
            raise HTTPException(status_code=404, detail="Profil tutor tidak ditemukan")

        conn.execute("DELETE FROM tutor_pencapaian WHERE tutor_nim = %s", (nim,))
        for urutan, teks in enumerate(data.pencapaian, start=1):
            conn.execute(
                """INSERT INTO tutor_pencapaian (tutor_nim, teks, urutan)
                   VALUES (%s, %s, %s)""",
                (nim, teks, urutan),
            )
        return _profil(conn, nim)


def _simpan_foto(nim: str, contents: bytes) -> dict:
    webp = _validate_photo(contents)
    filename = f"{uuid4().hex}.webp"
    save_storage_file(
        PHOTO_FOLDER,
        filename,
        webp,
        content_type="image/webp",
        remote_key=f"tutor-photos/{filename}",
    )

    berhasil_disimpan = False
    foto_lama = None
    try:
        with pool.connection() as conn:
            current = conn.execute(
                "SELECT foto_path FROM tutor WHERE nim = %s FOR UPDATE",
                (nim,),
            ).fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Profil tutor tidak ditemukan")
            conn.execute(
                """UPDATE tutor
                   SET foto_path = %s, updated_at = now()
                   WHERE nim = %s""",
                (filename, nim),
            )
            foto_lama = current["foto_path"]
        berhasil_disimpan = True
    finally:
        if not berhasil_disimpan:
            delete_storage_file(PHOTO_FOLDER, filename, remote_key=f"tutor-photos/{filename}")

    if foto_lama != filename:
        _hapus_file_foto(foto_lama)
    return {"foto_url": _foto_url(filename)}


def _hapus_foto(nim: str) -> None:
    with pool.connection() as conn:
        current = conn.execute(
            "SELECT foto_path FROM tutor WHERE nim = %s FOR UPDATE",
            (nim,),
        ).fetchone()
        if not current:
            raise HTTPException(status_code=404, detail="Profil tutor tidak ditemukan")
        conn.execute(
            """UPDATE tutor
               SET foto_path = NULL, updated_at = now()
               WHERE nim = %s""",
            (nim,),
        )
        foto_lama = current["foto_path"]
    _hapus_file_foto(foto_lama)


@router.get("/profil-saya")
def profil_saya(tutor: dict = Depends(wajib_tutor)):
    with pool.connection() as conn:
        return _profil(conn, tutor["nim"])


@router.put("/profil-saya")
def ubah_profil_saya(data: ProfilTutorUpdate, tutor: dict = Depends(wajib_tutor)):
    return _simpan_profil(tutor["nim"], data)


@router.post("/profil-saya/foto")
def unggah_foto_saya(
    file: UploadFile = File(...),
    tutor: dict = Depends(wajib_tutor),
):
    return _simpan_foto(tutor["nim"], file.file.read(MAX_PHOTO_BYTES + 1))


@router.delete("/profil-saya/foto")
def hapus_foto_saya(tutor: dict = Depends(wajib_tutor)):
    _hapus_foto(tutor["nim"])
    return {"message": "Foto profil dihapus"}


@admin_router.get("/tutor/{nim}/profil")
def profil_tutor_admin(nim: str):
    with pool.connection() as conn:
        return _profil(conn, nim)


@admin_router.put("/tutor/{nim}/profil")
def ubah_profil_tutor_admin(nim: str, data: ProfilTutorUpdate):
    return _simpan_profil(nim, data)


@admin_router.post("/tutor/{nim}/profil/foto")
def unggah_foto_tutor_admin(nim: str, file: UploadFile = File(...)):
    return _simpan_foto(nim, file.file.read(MAX_PHOTO_BYTES + 1))


@admin_router.delete("/tutor/{nim}/profil/foto")
def hapus_foto_tutor_admin(nim: str):
    _hapus_foto(nim)
    return {"message": "Foto profil dihapus"}
