from contextlib import contextmanager
from datetime import date, datetime, time, timezone

from fastapi import HTTPException
from pydantic import ValidationError
import pytest

from app.auth import wajib_admin
from app.main import app as main_app
from app.routers import pendaftaran, referral


class FakeCursor:
    def __init__(self, row=None, rows=None, rowcount=1):
        self.row = row
        self.rows = rows or []
        self.rowcount = rowcount

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class FakeConnection:
    def __init__(self, state):
        self.state = state

    def execute(self, query, params=()):
        sql = " ".join(query.lower().split())

        if sql.startswith("select lepas_kedaluwarsa()"):
            return FakeCursor()

        if "from kode_referral kr where upper(kr.kode) = %s" in sql:
            kode = params[0]
            item = self.state["kode_referral"].get(kode)
            if not item:
                return FakeCursor()
            return FakeCursor({
                "kode": item["kode"],
                "diskon_persen": item["diskon_persen"],
                "aktif": item["aktif"],
                "maks_pemakaian": item["maks_pemakaian"],
                "berlaku_sampai": item["berlaku_sampai"],
                "sudah_kedaluwarsa": item.get("sudah_kedaluwarsa", False),
            })

        if "select count(*) as jumlah from pendaftaran p" in sql:
            kode_a, kode_b = params[0], params[1]
            kecuali_no = params[2] if len(params) > 2 else None
            kode = (kode_a or kode_b).upper()
            count = 0
            for no_reg, reg in self.state["pendaftaran"].items():
                if kecuali_no is not None and no_reg == kecuali_no:
                    continue
                if reg["status"] not in ("menunggu_pembayaran", "lunas", "selesai", "draft"):
                    continue
                refs = self.state.get("pendaftaran_referral", {}).get(no_reg, [])
                matched = (reg.get("kode_referral") or "").upper() == kode or any(
                    item["kode"].upper() == kode for item in refs
                )
                if matched:
                    count += 1
            return FakeCursor({"jumlah": count})

        if sql.startswith("select 1 from kode_referral where upper(kode) = %s"):
            kode = params[0]
            return FakeCursor({"?column?": 1} if kode in self.state["kode_referral"] else None)

        if sql.startswith("select kode from kode_referral where upper(kode) = %s"):
            kode = params[0]
            item = self.state["kode_referral"].get(kode)
            return FakeCursor({"kode": item["kode"]} if item else None)

        if sql.startswith("insert into kode_referral"):
            kode, diskon_persen, maks_pemakaian, berlaku_sampai, catatan, dibuat_oleh = params
            now = datetime(2026, 11, 15, 8, 0, tzinfo=timezone.utc)
            row = {
                "kode": kode,
                "diskon_persen": diskon_persen,
                "aktif": True,
                "maks_pemakaian": maks_pemakaian,
                "berlaku_sampai": berlaku_sampai,
                "catatan": catatan,
                "dibuat_oleh": dibuat_oleh,
                "dibuat": now,
                "sudah_kedaluwarsa": False,
            }
            self.state["kode_referral"][kode] = row
            return FakeCursor(row)

        if sql.startswith("update kode_referral set"):
            kode = params[-1]
            item = self.state["kode_referral"][kode]
            set_part = sql.split("update kode_referral set", 1)[1].split(" where ", 1)[0]
            columns = [part.split("=")[0].strip() for part in set_part.split(",")]
            for col, val in zip(columns, params[:-1]):
                item[col] = val
            return FakeCursor()

        if "from pendaftaran p where upper(p.kode_referral) = upper(%s)" in sql:
            kode = params[0].upper()
            used = any(
                (reg.get("kode_referral") or "").upper() == kode
                or any(
                    item["kode"].upper() == kode
                    for item in self.state.get("pendaftaran_referral", {}).get(no_reg, [])
                )
                for no_reg, reg in self.state["pendaftaran"].items()
            )
            return FakeCursor({"?column?": 1} if used else None)

        if sql.startswith("delete from kode_referral where kode = %s"):
            self.state["kode_referral"].pop(params[0], None)
            return FakeCursor()

        if sql.startswith("select nim, kode_referral from pendaftaran where no_pendaftaran = %s"):
            reg = self.state["pendaftaran"].get(params[0])
            if not reg:
                return FakeCursor()
            return FakeCursor({"nim": reg["nim"], "kode_referral": reg.get("kode_referral")})

        if "from pendaftaran_referral pr" in sql:
            no_reg = params[0]
            items = self.state.get("pendaftaran_referral", {}).get(no_reg, [])
            return FakeCursor(rows=[
                {
                    "kode": item["kode"],
                    "diskon_persen": item["diskon_persen"],
                    "nim_peserta": item.get("nim_peserta"),
                    "nama_peserta": item.get("nama_peserta"),
                }
                for item in items
            ])

        if "from pendaftaran p where p.no_pendaftaran = %(no)s for update" in sql:
            no_reg = params["no"]
            nim = params["nim"]
            reg = self.state["pendaftaran"].get(no_reg)
            if not reg:
                return FakeCursor()
            peserta_list = self.state.get("peserta_pendaftaran", {}).get(no_reg, [reg["nim"]])
            return FakeCursor({
                **reg,
                "terdaftar_peserta": nim in peserta_list,
            })

        if "from bukti_pembayaran where no_pendaftaran = %s" in sql:
            proofs = self.state.get("bukti_pembayaran", {}).get(params[0], [])
            locked = any(item in ("menunggu", "disetujui") for item in proofs)
            return FakeCursor({"?column?": 1} if locked else None)

        if "select count(*) as jumlah from peserta_pendaftaran where no_pendaftaran = %s" in sql:
            no_reg = params[0]
            peserta_list = self.state.get("peserta_pendaftaran", {}).get(no_reg, ["PIC"])
            return FakeCursor({"jumlah": len(peserta_list)})

        if sql.startswith("insert into pendaftaran_referral"):
            no_reg, kode, nim_peserta, diskon_persen = params
            refs = self.state.setdefault("pendaftaran_referral", {}).setdefault(no_reg, [])
            refs.append({
                "kode": kode,
                "nim_peserta": nim_peserta,
                "nama_peserta": f"Peserta {nim_peserta}" if nim_peserta else None,
                "diskon_persen": diskon_persen,
            })
            return FakeCursor()

        if sql.startswith("update pendaftaran set kode_referral = %s"):
            kode, no_reg = params
            self.state["pendaftaran"][no_reg]["kode_referral"] = kode
            return FakeCursor()

        if sql.startswith("update pendaftaran set harga_final = %s"):
            harga_final, no_reg = params
            self.state["pendaftaran"][no_reg]["harga_final"] = harga_final
            return FakeCursor()

        if "from pendaftaran_matkul_paket where no_pendaftaran = %s" in sql:
            return FakeCursor(rows=[{"kode_mk": "MAT2111"}])

        if sql.startswith("select ajukan_pendaftaran_per_matkul("):
            no = params[0]
            reg = self.state["pendaftaran"][no]
            reg["status"] = "menunggu_pembayaran"
            reg["harga_awal"] = 200000
            reg["harga_final"] = 180000 if reg.get("kode_referral") else 200000
            self.state["ajukan_called"] = True
            return FakeCursor()

        if "from pendaftaran where no_pendaftaran = %s" in sql and "harga_awal, harga_final" in sql:
            reg = self.state["pendaftaran"][params[0]]
            return FakeCursor({
                "no_pendaftaran": reg["no_pendaftaran"],
                "status": reg["status"],
                "harga_awal": reg["harga_awal"],
                "harga_final": reg["harga_final"],
                "kode_referral": reg.get("kode_referral"),
                "batas_bayar": datetime(2026, 11, 16, 8, 0, tzinfo=timezone.utc),
            })

        if "from ketersediaan_tutor" in sql:
            return FakeCursor(rows=[{
                "tanggal": date(2026, 11, 20),
                "waktu_mulai": time(10, 0),
                "waktu_selesai": time(12, 0),
            }])

        raise AssertionError(f"Unexpected SQL in test fake: {sql}")


class FakePool:
    def __init__(self, state):
        self.state = state

    @contextmanager
    def connection(self):
        yield FakeConnection(self.state)


def test_app_routes_and_openapi_registered():
    schema = main_app.openapi()
    paths = schema["paths"]
    assert "/referral/cek" in paths
    assert "/admin/referral" in paths
    assert "/admin/referral/batch" in paths
    assert "/admin/referral/{kode}" in paths
    assert "/pendaftaran" in paths
    assert "/pendaftaran/{no}/ajukan" in paths
    assert "/pendaftaran/{no}/referral" in paths

    with pytest.raises(HTTPException) as exc:
        wajib_admin({"nim": "24100001", "is_admin": False})
    assert exc.value.status_code == 403


def test_normalisasi_kode_valid_and_invalid():
    assert referral.normalisasi_kode("  lgx-ab12 ") == "LGX-AB12"
    for bad in ("", "ab", "NO SPACE", "BAD@CODE"):
        with pytest.raises(HTTPException) as exc:
            referral.normalisasi_kode(bad)
        assert exc.value.status_code == 400


def test_cek_referral_states(monkeypatch):
    state = {
        "kode_referral": {
            "LGX-READY": {
                "kode": "LGX-READY",
                "diskon_persen": 10,
                "aktif": True,
                "maks_pemakaian": 1,
                "berlaku_sampai": None,
                "sudah_kedaluwarsa": False,
            },
            "LGX-OFF": {
                "kode": "LGX-OFF",
                "diskon_persen": 10,
                "aktif": False,
                "maks_pemakaian": 1,
                "berlaku_sampai": None,
                "sudah_kedaluwarsa": False,
            },
            "LGX-EXP": {
                "kode": "LGX-EXP",
                "diskon_persen": 10,
                "aktif": True,
                "maks_pemakaian": 1,
                "berlaku_sampai": datetime(2026, 1, 1, tzinfo=timezone.utc),
                "sudah_kedaluwarsa": True,
            },
            "LGX-USED": {
                "kode": "LGX-USED",
                "diskon_persen": 10,
                "aktif": True,
                "maks_pemakaian": 1,
                "berlaku_sampai": None,
                "sudah_kedaluwarsa": False,
            },
        },
        "pendaftaran": {
            10: {"no_pendaftaran": 10, "nim": "24999", "kode_referral": "LGX-USED", "status": "lunas"}
        },
    }
    monkeypatch.setattr(referral, "pool", FakePool(state))
    user = {"nim": "24100001", "nama": "Tester LOGIX", "is_admin": False}

    ok = referral.cek_referral(referral.CekReferralPayload(kode=" lgx-ready "), user)
    assert ok == {
        "valid": True,
        "kode": "LGX-READY",
        "diskon_persen": 10.0,
        "maks_pemakaian": 1,
        "jumlah_terpakai": 0,
        "sisa_kuota": 1,
        "berlaku_sampai": None,
    }

    for kode, expected_code in [
        ("NOPE-123", 404),
        ("LGX-OFF", 400),
        ("LGX-EXP", 400),
        ("LGX-USED", 400),
    ]:
        with pytest.raises(HTTPException) as exc:
            referral.cek_referral(referral.CekReferralPayload(kode=kode), user)
        assert exc.value.status_code == expected_code


def test_admin_create_batch_update_and_delete_referral(monkeypatch):
    state = {
        "kode_referral": {},
        "pendaftaran": {
            21: {"no_pendaftaran": 21, "nim": "24100001", "kode_referral": "STORY-01", "status": "lunas"}
        },
    }
    monkeypatch.setattr(referral, "pool", FakePool(state))
    admin = {"nim": "ADMIN01", "nama": "Admin LOGIX", "is_admin": True}

    created = referral.buat_referral_admin(
        referral.ReferralBaru(
            kode="story-01",
            diskon_persen=10,
            maks_pemakaian=1,
            catatan="IG Story",
        ),
        admin,
    )
    assert created["kode"] == "STORY-01"
    assert created["status_kode"] == "tersedia"

    with pytest.raises(HTTPException) as dup:
        referral.buat_referral_admin(referral.ReferralBaru(kode="STORY-01"), admin)
    assert dup.value.status_code == 409

    auto = referral.buat_referral_admin(referral.ReferralBaru(diskon_persen=10), admin)
    assert auto["kode"].startswith("LGX-")

    with pytest.raises(ValidationError):
        referral.ReferralBatchBaru(jumlah=0)
    with pytest.raises(ValidationError):
        referral.ReferralUpdate()

    payload = referral.buat_referral_batch_admin(
        referral.ReferralBatchBaru(
            jumlah=3,
            prefix="kelas",
            maks_pemakaian=1,
            catatan="Kalkulus A",
        ),
        admin,
    )
    assert payload["dibuat"] == 3
    codes = [item["kode"] for item in payload["items"]]
    assert len(set(codes)) == 3
    assert all(code.startswith("KELAS-") for code in codes)
    assert payload["items"][0]["catatan"] == "Kalkulus A (#1/3)"

    patched = referral.ubah_referral_admin(
        codes[0],
        referral.ReferralUpdate(aktif=False, catatan="Paused"),
    )
    assert patched == {"kode": codes[0], "diperbarui": True}
    assert state["kode_referral"][codes[0]]["aktif"] is False
    assert state["kode_referral"][codes[0]]["catatan"] == "Paused"

    with pytest.raises(HTTPException) as used_del:
        referral.hapus_referral_admin("STORY-01")
    assert used_del.value.status_code == 409

    deleted = referral.hapus_referral_admin(codes[1])
    assert deleted == {"kode": codes[1], "dihapus": True}
    assert codes[1] not in state["kode_referral"]


def test_ajukan_pendaftaran_validates_own_referral_and_blocks_exhausted(monkeypatch):
    state = {
        "kode_referral": {
            "LGX-ONE": {
                "kode": "LGX-ONE",
                "diskon_persen": 10,
                "aktif": True,
                "maks_pemakaian": 1,
                "berlaku_sampai": None,
                "sudah_kedaluwarsa": False,
            },
        },
        "pendaftaran": {
            50: {"no_pendaftaran": 50, "nim": "24100001", "kode_referral": "LGX-ONE", "status": "draft"},
            51: {"no_pendaftaran": 51, "nim": "24100002", "kode_referral": "LGX-ONE", "status": "draft"},
        },
        "ajukan_called": False,
    }
    monkeypatch.setattr(referral, "pool", FakePool(state))
    monkeypatch.setattr(pendaftaran, "pool", FakePool(state))

    pengajuan = pendaftaran.Pengajuan(
        sesi=[pendaftaran.Sesi(tanggal=date(2026, 11, 20), jam_mulai=time(10, 0))]
    )

    with pytest.raises(HTTPException) as blocked:
        pendaftaran.ajukan_pendaftaran(51, pengajuan, {"nim": "24100002", "is_admin": False})
    assert blocked.value.status_code == 400
    assert state["ajukan_called"] is False

    state["pendaftaran"][51]["status"] = "batal"
    submitted = pendaftaran.ajukan_pendaftaran(50, pengajuan, {"nim": "24100001", "is_admin": False})
    assert submitted["kode_referral"] == "LGX-ONE"
    assert submitted["harga_awal"] == 200000
    assert submitted["harga_final"] == 180000
    assert state["ajukan_called"] is True


def test_hitung_harga_final_per_peserta_proporsional():
    # 1 peserta, 1 kode -> 90%
    assert pendaftaran._hitung_harga_final_per_peserta(200000, [{"diskon_persen": 10}], 1) == 180000
    # 5 peserta (@100k = 500k), hanya 1 orang upload SG -> hanya 1 porsi peserta didiskon 10% (-10k -> 490k)
    assert pendaftaran._hitung_harga_final_per_peserta(500000, [{"diskon_persen": 10}], 5) == 490000
    # 5 peserta, 3 orang punya kode -> 3/5 x 10% = -30k -> 470k
    assert pendaftaran._hitung_harga_final_per_peserta(500000, [{"diskon_persen": 10}] * 3, 5) == 470000
    # 5 peserta, semua 5 orang punya kode -> penuh 10% (-50k -> 450k)
    assert pendaftaran._hitung_harga_final_per_peserta(500000, [{"diskon_persen": 10}] * 5, 5) == 450000


def test_peserta_non_pic_bisa_klaim_referral_di_kelas_baru(monkeypatch):
    state = {
        "kode_referral": {
            f"LGX-0{i}": {
                "kode": f"LGX-0{i}",
                "diskon_persen": 10,
                "aktif": True,
                "maks_pemakaian": 1,
                "berlaku_sampai": None,
                "sudah_kedaluwarsa": False,
            }
            for i in range(1, 7)
        },
        "pendaftaran": {
            70: {
                "no_pendaftaran": 70,
                "nim": "PIC_B",
                "kode_referral": None,
                "status": "menunggu_pembayaran",
                "harga_awal": 500000,
                "harga_final": 500000,
            },
        },
        "peserta_pendaftaran": {
            70: ["PIC_B", "USER_A", "USER_E", "USER_F", "USER_G"],
        },
        "pendaftaran_referral": {70: []},
        "bukti_pembayaran": {70: []},
    }
    monkeypatch.setattr(referral, "pool", FakePool(state))
    monkeypatch.setattr(pendaftaran, "pool", FakePool(state))

    # Bukan anggota kelas ditolak (404)
    with pytest.raises(HTTPException) as outsider:
        pendaftaran.tambah_referral_pendaftaran(
            70,
            pendaftaran.PasangReferralPayload(kode="LGX-01"),
            {"nim": "OUTSIDER", "is_admin": False},
        )
    assert outsider.value.status_code == 404

    # USER_A (peserta biasa, bukan PIC_B) memasang kodenya sendiri -> total turun dari 500k menjadi 490k
    claimed = pendaftaran.tambah_referral_pendaftaran(
        70,
        pendaftaran.PasangReferralPayload(kode=" lgx-01 "),
        {"nim": "USER_A", "is_admin": False},
    )
    assert claimed["kode_referral"] == "LGX-01"
    assert claimed["jumlah_peserta"] == 5
    assert claimed["harga_final"] == 490000
    assert len(claimed["kode_referrals"]) == 1

    # USER_A tidak boleh klaim kode kedua untuk akunnya sendiri di pendaftaran yg sama
    with pytest.raises(HTTPException) as second_claim:
        pendaftaran.tambah_referral_pendaftaran(
            70,
            pendaftaran.PasangReferralPayload(kode="LGX-02"),
            {"nim": "USER_A", "is_admin": False},
        )
    assert second_claim.value.status_code == 400

    # Kode LGX-01 yang sama ditolak jika mau dipakai lagi
    with pytest.raises(HTTPException) as dup_code:
        pendaftaran.tambah_referral_pendaftaran(
            70,
            pendaftaran.PasangReferralPayload(kode="LGX-01"),
            {"nim": "PIC_B", "is_admin": False},
        )
    assert dup_code.value.status_code == 400

    # PIC_B bisa menambahkan kode teman lain hingga maksimal 5 slot (4 kode lagi)
    for code in ("LGX-02", "LGX-03", "LGX-04", "LGX-05"):
        res = pendaftaran.tambah_referral_pendaftaran(
            70,
            pendaftaran.PasangReferralPayload(kode=code),
            {"nim": "PIC_B", "is_admin": False},
        )
    assert res["harga_final"] == 450000

    # Kode ke-6 melebihi jumlah peserta (5) -> ditolak 400
    with pytest.raises(HTTPException) as overflow:
        pendaftaran.tambah_referral_pendaftaran(
            70,
            pendaftaran.PasangReferralPayload(kode="LGX-06"),
            {"nim": "PIC_B", "is_admin": False},
        )
    assert overflow.value.status_code == 400

    # Jika bukti bayar sudah dikirim/disetujui, penambahan referral ditolak 409
    state["pendaftaran_referral"][70].pop()
    state["bukti_pembayaran"][70].append("menunggu")
    with pytest.raises(HTTPException) as locked:
        pendaftaran.tambah_referral_pendaftaran(
            70,
            pendaftaran.PasangReferralPayload(kode="LGX-06"),
            {"nim": "PIC_B", "is_admin": False},
        )
    assert locked.value.status_code == 409

