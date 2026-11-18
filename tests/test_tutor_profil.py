from contextlib import contextmanager
from io import BytesIO

from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastapi.staticfiles import StaticFiles
from PIL import Image
import pytest

from app.auth import pengguna_saat_ini
from app.routers import katalog, tutor_profil


class FakeCursor:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows or []

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class FakeConnection:
    def __init__(self, state):
        self.state = state

    def execute(self, query, params=()):
        sql = " ".join(query.lower().split())
        if "from anggota a" in sql and "join tutor t" in sql:
            nim = params[0]
            member = self.state["anggota"].get(nim)
            tutor = self.state["tutor"].get(nim)
            if not member or not tutor:
                return FakeCursor()
            return FakeCursor({
                **member,
                "foto_path": tutor["foto_path"],
                "deskripsi": tutor["deskripsi_singkat"],
                "pencapaian": [
                    item["teks"]
                    for item in sorted(
                        self.state["pencapaian"].get(nim, []),
                        key=lambda item: (item["urutan"], item["id"]),
                    )
                ],
            })

        if sql.startswith("select a.nim, a.nama, a.prodi,"):
            return FakeCursor(rows=[{
                **self.state["anggota"]["T1"],
                "mata_kuliah": ["MAT2111"],
                "foto_url": tutor_profil._foto_url(
                    self.state["tutor"]["T1"]["foto_path"]
                ),
                "deskripsi": self.state["tutor"]["T1"]["deskripsi_singkat"],
                "pencapaian": [
                    item["teks"]
                    for item in self.state["pencapaian"].get("T1", [])
                ],
            }])

        if sql.startswith("update anggota set nama"):
            nama, prodi, nim = params
            member = self.state["anggota"].get(nim)
            if member:
                member.update(nama=nama, prodi=prodi)
                return FakeCursor({"nim": nim})
            return FakeCursor()

        if sql.startswith("update tutor set deskripsi_singkat"):
            deskripsi, nim = params
            tutor = self.state["tutor"].get(nim)
            if tutor:
                tutor["deskripsi_singkat"] = deskripsi
                return FakeCursor({"nim": nim})
            return FakeCursor()

        if sql.startswith("delete from tutor_pencapaian"):
            self.state["pencapaian"][params[0]] = []
            return FakeCursor()

        if sql.startswith("insert into tutor_pencapaian"):
            nim, teks, urutan = params
            items = self.state["pencapaian"].setdefault(nim, [])
            items.append({"id": len(items) + 1, "teks": teks, "urutan": urutan})
            return FakeCursor()

        if sql.startswith("select foto_path from tutor where nim = %s for update"):
            nim = params[0]
            tutor = self.state["tutor"].get(nim)
            if tutor:
                return FakeCursor({"foto_path": tutor["foto_path"]})
            return FakeCursor()

        if sql.startswith("update tutor set foto_path = null"):
            nim = params[0]
            tutor = self.state["tutor"].get(nim)
            if tutor:
                tutor["foto_path"] = None
            return FakeCursor()

        if sql.startswith("update tutor set foto_path ="):
            filename, nim = params
            tutor = self.state["tutor"].get(nim)
            if tutor:
                tutor["foto_path"] = filename
            return FakeCursor()

        raise AssertionError(f"Unmocked SQL: {query}")


class FakePool:
    def __init__(self):
        self.state = {
            "anggota": {
                "T1": {"nim": "T1", "nama": "Tutor Satu", "prodi": "Matematika"},
                "T2": {"nim": "T2", "nama": "Tutor Dua", "prodi": "Fisika"},
            },
            "tutor": {
                "T1": {"aktif": True, "foto_path": None, "deskripsi_singkat": None},
                "T2": {"aktif": True, "foto_path": None, "deskripsi_singkat": None},
            },
            "pencapaian": {"T1": [], "T2": []},
        }

    @contextmanager
    def connection(self):
        yield FakeConnection(self.state)


@pytest.fixture
def api(monkeypatch, tmp_path):
    pool = FakePool()
    monkeypatch.setattr(tutor_profil, "pool", pool)
    monkeypatch.setattr(katalog, "pool", pool)
    monkeypatch.setattr(tutor_profil, "PHOTO_FOLDER", tmp_path)
    user = {"nim": "T1", "is_admin": False, "is_tutor": True}
    app = FastAPI()
    app.include_router(katalog.router)
    app.include_router(tutor_profil.router)
    app.include_router(tutor_profil.admin_router)
    app.mount(
        "/media/tutor-photos",
        StaticFiles(directory=tmp_path, check_dir=False),
    )
    app.dependency_overrides[pengguna_saat_ini] = lambda: user
    return TestClient(app), pool, user


def _payload(**changes):
    value = {
        "nama": "Tutor Satu",
        "prodi": "Matematika",
        "deskripsi": "Deskripsi singkat",
        "pencapaian": ["Penghargaan"],
    }
    value.update(changes)
    return value


def _image_bytes(image_format="PNG"):
    image = Image.new("RGB", (640, 320), color="blue")
    output = BytesIO()
    if image_format == "JPEG":
        exif = Image.Exif()
        exif[270] = "private metadata"
        image.save(output, format=image_format, exif=exif)
    else:
        image.save(output, format=image_format)
    return output.getvalue()


def test_tutor_updates_only_own_profile_and_normalizes_fields(api):
    client, pool, _ = api
    response = client.put(
        "/tutor/profil-saya",
        json=_payload(
            nama="  Tutor Baru  ",
            prodi="  Matematika Terapan ",
            deskripsi="   ",
            pencapaian=["   ", "  Juara Olimpiade  "],
        ),
    )

    assert response.status_code == 200
    assert response.json()["nama"] == "Tutor Baru"
    assert response.json()["prodi"] == "Matematika Terapan"
    assert response.json()["deskripsi"] is None
    assert response.json()["pencapaian"] == ["Juara Olimpiade"]
    assert pool.state["anggota"]["T2"]["nama"] == "Tutor Dua"


def test_tutor_reads_own_profile(api):
    client, _, _ = api

    response = client.get("/tutor/profil-saya")

    assert response.status_code == 200
    assert response.json()["nim"] == "T1"
    assert response.json()["nama"] == "Tutor Satu"
    assert response.json()["foto_url"] is None


@pytest.mark.parametrize(
    "payload",
    [
        _payload(nama="x" * 81),
        _payload(nama="   "),
        _payload(prodi="x" * 101),
        _payload(deskripsi="x" * 501),
        _payload(pencapaian=["x" * 121]),
        _payload(pencapaian=[f"A{i}" for i in range(9)]),
    ],
)
def test_profile_length_validation(api, payload):
    client, pool, _ = api
    response = client.put("/tutor/profil-saya", json=payload)

    assert response.status_code == 422
    assert pool.state["anggota"]["T1"]["nama"] == "Tutor Satu"


def test_customer_cannot_write_profile(api):
    client, _, user = api
    user.update(is_admin=False, is_tutor=False, nim="C1")

    response = client.put("/tutor/profil-saya", json=_payload())

    assert response.status_code == 403


def test_tutor_cannot_edit_other_tutor_via_admin_route(api):
    client, _, _ = api

    response = client.put("/admin/tutor/T2/profil", json=_payload())

    assert response.status_code == 403


def test_admin_can_read_and_update_any_tutor(api):
    client, pool, user = api
    user.update(is_admin=True, is_tutor=False)

    read = client.get("/admin/tutor/T2/profil")
    updated = client.put(
        "/admin/tutor/T2/profil",
        json=_payload(nama="Tutor Admin", prodi="Fisika"),
    )
    uploaded = client.post(
        "/admin/tutor/T2/profil/foto",
        files={"file": ("profile.png", _image_bytes(), "image/png")},
    )
    removed = client.delete("/admin/tutor/T2/profil/foto")

    assert read.status_code == 200
    assert updated.status_code == 200
    assert pool.state["anggota"]["T2"]["nama"] == "Tutor Admin"
    assert uploaded.status_code == 200
    assert uploaded.json()["foto_url"].startswith("/media/tutor-photos/")
    assert removed.status_code == 200


def test_catalog_keeps_legacy_fields_and_adds_profile_fields(api):
    client, _, user = api
    user.update(is_admin=False, is_tutor=False, is_pelanggan=True)

    response = client.get("/tutor")

    assert response.status_code == 200
    profile = response.json()[0]
    assert {"nim", "nama", "prodi", "mata_kuliah"} <= profile.keys()
    assert profile["foto_url"] is None
    assert profile["deskripsi"] is None
    assert profile["pencapaian"] == []


def test_photo_rejects_non_image_and_oversized_upload(api):
    client, _, _ = api

    invalid = client.post(
        "/tutor/profil-saya/foto",
        files={"file": ("profile.jpg", b"not an image", "image/jpeg")},
    )
    invalid_with_magic = client.post(
        "/tutor/profil-saya/foto",
        files={"file": ("profile.jpg", b"\xff\xd8\xffmalformed", "image/jpeg")},
    )
    oversized = client.post(
        "/tutor/profil-saya/foto",
        files={
            "file": (
                "profile.png",
                _image_bytes() + b"x" * (2 * 1024 * 1024),
                "image/png",
            )
        },
    )

    assert invalid.status_code == 400
    assert invalid_with_magic.status_code == 400
    assert oversized.status_code == 413


@pytest.mark.parametrize("image_format", ["JPEG", "PNG", "WEBP"])
def test_photo_upload_replaces_previous_and_delete_removes_file(api, image_format):
    client, pool, _ = api
    uploaded = client.post(
        "/tutor/profil-saya/foto",
        files={"file": ("profile", _image_bytes(image_format), "image/png")},
    )
    first_url = uploaded.json()["foto_url"]
    first_file = tutor_profil.PHOTO_FOLDER / first_url.rsplit("/", 1)[1]
    served = client.get(first_url)

    replaced = client.post(
        "/tutor/profil-saya/foto",
        files={"file": ("profile", _image_bytes("PNG"), "application/octet-stream")},
    )
    second_url = replaced.json()["foto_url"]
    second_file = tutor_profil.PHOTO_FOLDER / second_url.rsplit("/", 1)[1]
    with Image.open(second_file) as image:
        assert image.format == "WEBP"
        assert image.size == (512, 512)
        assert not image.getexif()

    removed = client.delete("/tutor/profil-saya/foto")

    assert uploaded.status_code == 200
    assert served.status_code == 200
    assert replaced.status_code == 200
    assert removed.status_code == 200
    assert not first_file.exists()
    assert not second_file.exists()
    assert pool.state["tutor"]["T1"]["foto_path"] is None
