import mimetypes
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from pydantic_settings import BaseSettings, SettingsConfigDict


class StorageSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_bucket: str = "logix-storage"


storage_settings = StorageSettings()


def supabase_aktif() -> bool:
    return bool(
        storage_settings.supabase_url.strip()
        and storage_settings.supabase_service_role_key.strip()
    )


def _normalize_key(relative_path: str) -> str:
    return relative_path.replace("\\", "/").lstrip("/")


def _object_url(relative_path: str) -> str:
    base = storage_settings.supabase_url.strip().rstrip("/")
    bucket = quote(storage_settings.supabase_bucket.strip(), safe="")
    key = quote(_normalize_key(relative_path), safe="/")
    return f"{base}/storage/v1/object/{bucket}/{key}"


def _auth_headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    token = storage_settings.supabase_service_role_key.strip()
    headers = {"apikey": token}
    if not token.startswith("sb_"):
        headers["Authorization"] = f"Bearer {token}"
    if extra:
        headers.update(extra)
    return headers


def save_storage_file(
    local_root: Path,
    relative_path: str,
    data: bytes,
    content_type: str | None = None,
    remote_key: str | None = None,
) -> None:
    """Save file to Supabase Storage if configured, otherwise to local disk."""
    local_rel = _normalize_key(relative_path)
    key = _normalize_key(remote_key) if remote_key else local_rel
    if supabase_aktif():
        mime = content_type or mimetypes.guess_type(key)[0] or "application/octet-stream"
        req = Request(
            _object_url(key),
            data=data,
            method="POST",
            headers=_auth_headers({
                "Content-Type": mime,
                "x-upsert": "true",
            }),
        )
        with urlopen(req, timeout=20) as resp:
            resp.read()
        return

    dest = (local_root / local_rel).resolve()
    if local_root.resolve() not in dest.parents:
        raise ValueError("Invalid storage path")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)


def read_storage_file(
    local_root: Path,
    relative_path: str,
    remote_key: str | None = None,
) -> tuple[bytes, str] | None:
    """Read file bytes and content-type from local disk or Supabase Storage."""
    local_rel = _normalize_key(relative_path)
    key = _normalize_key(remote_key) if remote_key else local_rel
    mime = mimetypes.guess_type(key)[0] or "application/octet-stream"

    local_file = (local_root / local_rel).resolve()
    if local_root.resolve() in local_file.parents and local_file.is_file():
        return local_file.read_bytes(), mime

    if not supabase_aktif():
        return None

    req = Request(_object_url(key), method="GET", headers=_auth_headers())
    try:
        with urlopen(req, timeout=20) as resp:
            ctype = resp.headers.get("Content-Type") or mime
            return resp.read(), ctype
    except HTTPError as exc:
        if exc.code in (400, 404):
            return None
        raise
    except URLError:
        return None


def delete_storage_file(
    local_root: Path,
    relative_path: str,
    remote_key: str | None = None,
) -> None:
    """Delete file from local disk and Supabase Storage if configured."""
    local_rel = _normalize_key(relative_path)
    key = _normalize_key(remote_key) if remote_key else local_rel
    local_file = (local_root / local_rel).resolve()
    if local_root.resolve() in local_file.parents and local_file.is_file():
        local_file.unlink()

    if not supabase_aktif():
        return

    req = Request(_object_url(key), method="DELETE", headers=_auth_headers())
    try:
        with urlopen(req, timeout=15) as resp:
            resp.read()
    except HTTPError as exc:
        if exc.code not in (400, 404):
            raise
    except URLError:
        pass
