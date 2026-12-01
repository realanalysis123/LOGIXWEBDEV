from datetime import date, datetime, time, timedelta
from typing import Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import AnyHttpUrl, BaseModel, Field, field_validator

from app.auth import wajib_admin
from app.db import pool
from app.routers.bukti import FOLDER
from app.storage import read_storage_file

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
    hasil = read_storage_file(FOLDER, b["file_path"])
    if not hasil:
        raise HTTPException(status_code=404, detail="File bukti tidak ada di server")
    isi, media_type = hasil
    return Response(content=isi, media_type=media_type)

class Terima(BaseModel):
    metode: str = Field(default="transfer", min_length=1, max_length=30)


class RuanganKelas(BaseModel):
    ruangan: Literal[
        "Golden Corner",
        "Departemen Matematika",
        "Plaza Fisika",
        "Departemen Fisika",
    ]
    kode_mk: str | None = None


class UbahJadwalSesi(BaseModel):
    tanggal: date
    jam_mulai: time


def _ambil_slot_jadwal_kelas(conn, no_pendaftaran: int, kode_mk: str) -> list[dict]:
    rows = conn.execute(
        """SELECT slot_id, tanggal,
                  to_char(waktu_mulai, 'HH24:MI') AS waktu_mulai,
                  to_char(waktu_selesai, 'HH24:MI') AS waktu_selesai
           FROM ketersediaan_tutor
           WHERE no_pendaftaran = %s
             AND kode_mk = %s
             AND status IN ('ditahan', 'terpakai')
           ORDER BY tanggal, waktu_mulai, slot_id""",
        (no_pendaftaran, kode_mk),
    ).fetchall()
    return [
        {
            "slot_id": row["slot_id"],
            "tanggal": str(row["tanggal"]),
            "waktu_mulai": row["waktu_mulai"],
            "waktu_selesai": row["waktu_selesai"],
        }
        for row in rows
    ]


def _ringkasan_jadwal_kelas(conn, no_pendaftaran: int, kode_mk: str) -> str | None:
    row = conn.execute(
        """SELECT string_agg(
                      to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                      to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                      to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                      E'\\n' ORDER BY k.tanggal, k.waktu_mulai, k.slot_id
                  ) AS ringkasan
           FROM ketersediaan_tutor k
           WHERE k.no_pendaftaran = %s
             AND k.kode_mk = %s
             AND k.status IN ('ditahan', 'terpakai')""",
        (no_pendaftaran, kode_mk),
    ).fetchone()
    return row["ringkasan"] if row else None


class LinkKelasOnline(BaseModel):
    link_meeting: AnyHttpUrl
    kode_mk: str | None = None

    @field_validator("link_meeting")
    @classmethod
    def require_https(cls, link_meeting: AnyHttpUrl) -> AnyHttpUrl:
        if link_meeting.scheme != "https":
            raise ValueError("Tautan Zoom harus menggunakan HTTPS")
        host = (link_meeting.host or "").lower()
        if not (
            host == "zoom.us"
            or host.endswith(".zoom.us")
            or host == "zoom.com"
            or host.endswith(".zoom.com")
        ):
            raise ValueError("Tautan harus berasal dari domain Zoom")
        return link_meeting


@router.get("/kelas/online")
def daftar_kelas_online():
    with pool.connection() as conn:
        rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, pj.nama AS penanggung_jawab,
                      a.nama AS tutor, pmp.link_meeting, mk.nama_mk, pmp.kode_mk,
                      jadwal.ringkasan AS jadwal
               FROM pendaftaran_matkul_paket pmp
               JOIN pendaftaran p ON p.no_pendaftaran = pmp.no_pendaftaran
               JOIN anggota pj ON pj.nim = p.nim
               JOIN anggota a ON a.nim = pmp.tutor_nim
               JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
               LEFT JOIN LATERAL (
                   SELECT string_agg(
                              to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                              to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                              to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                              E'\\n' ORDER BY k.tanggal, k.waktu_mulai, k.slot_id
                          ) AS ringkasan
                   FROM ketersediaan_tutor k
                   WHERE k.no_pendaftaran = p.no_pendaftaran
                     AND k.kode_mk = pmp.kode_mk AND k.status IN ('ditahan', 'terpakai')
               ) jadwal ON true
               WHERE pmp.jenis_kelas = 'online'
                 AND p.status IN ('lunas', 'selesai')
               ORDER BY p.no_pendaftaran DESC, mk.nama_mk"""
        ).fetchall()
        for row in rows:
            row["jadwal_slots"] = _ambil_slot_jadwal_kelas(conn, row["no_pendaftaran"], row["kode_mk"])
        return rows


@router.patch("/kelas/online/{no}/link-meeting")
def simpan_link_meeting(no: int, data: LinkKelasOnline):
    with pool.connection() as conn:
        if data.kode_mk:
            updated = conn.execute(
                """UPDATE pendaftaran_matkul_paket pmp
                   SET link_meeting = %s
                   FROM pendaftaran p
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.no_pendaftaran = %s AND pmp.kode_mk = %s
                     AND pmp.jenis_kelas = 'online'
                     AND p.status IN ('lunas', 'selesai')
                   RETURNING pmp.kode_mk""",
                (str(data.link_meeting), no, data.kode_mk),
            ).fetchone()
            if not updated:
                raise HTTPException(status_code=404, detail="Mata kuliah online tidak ditemukan")
            return {
                "no_pendaftaran": no,
                "kode_mk": updated["kode_mk"],
                "link_meeting": str(data.link_meeting),
            }
        updated = conn.execute(
            """UPDATE pendaftaran_matkul_paket pmp
               SET link_meeting = %s
               FROM pendaftaran p
               WHERE pmp.no_pendaftaran = p.no_pendaftaran
                 AND pmp.no_pendaftaran = %s
                 AND pmp.jenis_kelas = 'online'
                 AND p.status IN ('lunas', 'selesai')
               RETURNING pmp.kode_mk""",
            (str(data.link_meeting), no),
        ).fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Kelas online tidak ditemukan")
    return {"no_pendaftaran": no, "link_meeting": str(data.link_meeting)}


@router.get("/kelas/offline")
def daftar_kelas_offline():
    with pool.connection() as conn:
        rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, pj.nama AS penanggung_jawab,
                      a.nama AS tutor,
                      pmp.lokasi_offline AS ruangan,
                      mk.nama_mk, pmp.kode_mk, jadwal.ringkasan AS jadwal
               FROM pendaftaran_matkul_paket pmp
               JOIN pendaftaran p ON p.no_pendaftaran = pmp.no_pendaftaran
               JOIN anggota pj ON pj.nim = p.nim
               JOIN anggota a ON a.nim = pmp.tutor_nim
               JOIN mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
               LEFT JOIN LATERAL (
                   SELECT string_agg(
                              to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                              to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                              to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                              E'\\n' ORDER BY k.tanggal, k.waktu_mulai, k.slot_id
                          ) AS ringkasan
                   FROM ketersediaan_tutor k
                   WHERE k.no_pendaftaran = p.no_pendaftaran
                     AND k.kode_mk = pmp.kode_mk AND k.status IN ('ditahan', 'terpakai')
               ) jadwal ON true
               WHERE pmp.jenis_kelas = 'offline'
                 AND p.status IN ('lunas', 'selesai')
               ORDER BY p.no_pendaftaran DESC, mk.nama_mk"""
        ).fetchall()
        for row in rows:
            row["jadwal_slots"] = _ambil_slot_jadwal_kelas(conn, row["no_pendaftaran"], row["kode_mk"])
        return rows


@router.patch("/jadwal/{slot_id}")
def ubah_jadwal_sesi_admin(slot_id: int, data: UbahJadwalSesi):
    jam_mulai = data.jam_mulai.replace(second=0, microsecond=0)
    if jam_mulai < time(8, 0) or jam_mulai > time(20, 0):
        raise HTTPException(
            status_code=400,
            detail="Jam mulai sesi harus antara pukul 08:00 dan 20:00 WIB",
        )
    jam_selesai = (datetime.combine(data.tanggal, jam_mulai) + timedelta(hours=2)).time()

    with pool.connection() as conn:
        slot = conn.execute(
            """SELECT slot_id, tutor_nim, tanggal, waktu_mulai, waktu_selesai,
                      status, no_pendaftaran, kode_mk
               FROM ketersediaan_tutor
               WHERE slot_id = %s AND status IN ('ditahan', 'terpakai')
               FOR UPDATE""",
            (slot_id,),
        ).fetchone()
        if not slot or slot["no_pendaftaran"] is None:
            raise HTTPException(status_code=404, detail="Slot jadwal kelas tidak ditemukan")

        bentrok_tutor = conn.execute(
            """SELECT status, waktu_mulai, waktu_selesai
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s
                 AND tanggal = %s
                 AND slot_id <> %s
                 AND status IN ('libur', 'ditahan', 'terpakai')
                 AND waktu_mulai < %s
                 AND waktu_selesai > %s
               LIMIT 1""",
            (slot["tutor_nim"], data.tanggal, slot_id, jam_selesai, jam_mulai),
        ).fetchone()
        if bentrok_tutor:
            ket = "waktu libur tutor" if bentrok_tutor["status"] == "libur" else "jadwal kelas lain"
            raise HTTPException(
                status_code=400,
                detail=f"Jadwal {data.tanggal} pukul {jam_mulai.strftime('%H:%M')} berbenturan dengan {ket}",
            )

        bentrok_pendaftaran = conn.execute(
            """SELECT kode_mk
               FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s
                 AND tanggal = %s
                 AND slot_id <> %s
                 AND status IN ('ditahan', 'terpakai')
                 AND waktu_mulai < %s
                 AND waktu_selesai > %s
               LIMIT 1""",
            (slot["no_pendaftaran"], data.tanggal, slot_id, jam_selesai, jam_mulai),
        ).fetchone()
        if bentrok_pendaftaran:
            raise HTTPException(
                status_code=400,
                detail="Jadwal berbenturan dengan sesi lain pada pendaftaran yang sama",
            )

        jumlah_sesi_hari = conn.execute(
            """SELECT COUNT(*) AS n
               FROM ketersediaan_tutor
               WHERE tutor_nim = %s
                 AND tanggal = %s
                 AND slot_id <> %s
                 AND status IN ('ditahan', 'terpakai')""",
            (slot["tutor_nim"], data.tanggal, slot_id),
        ).fetchone()["n"]
        if jumlah_sesi_hari >= 2:
            raise HTTPException(
                status_code=400,
                detail=f"Tutor sudah memiliki 2 sesi kelas pada tanggal {data.tanggal}",
            )

        try:
            conn.execute(
                """UPDATE ketersediaan_tutor
                   SET tanggal = %s,
                       waktu_mulai = %s,
                       waktu_selesai = %s
                   WHERE slot_id = %s""",
                (data.tanggal, jam_mulai, jam_selesai, slot_id),
            )
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        except psycopg.errors.UniqueViolation:
            raise HTTPException(
                status_code=400,
                detail="Slot pada tanggal dan jam mulai tersebut sudah terisi",
            )

        no_pendaftaran = int(slot["no_pendaftaran"])
        kode_mk = slot["kode_mk"]
        conn.execute("SELECT antrikan_email_tutor(%s)", (no_pendaftaran,))
        ringkasan = _ringkasan_jadwal_kelas(conn, no_pendaftaran, kode_mk)
        slots_terbaru = _ambil_slot_jadwal_kelas(conn, no_pendaftaran, kode_mk)

    return {
        "slot_id": slot_id,
        "no_pendaftaran": no_pendaftaran,
        "kode_mk": kode_mk,
        "tanggal": str(data.tanggal),
        "waktu_mulai": jam_mulai.strftime("%H:%M"),
        "waktu_selesai": jam_selesai.strftime("%H:%M"),
        "jadwal": ringkasan,
        "jadwal_slots": slots_terbaru,
        "email_diantrikan": True,
    }


@router.patch("/kelas/offline/{no}/ruangan")
def simpan_ruangan_kelas(no: int, data: RuanganKelas):
    ruangan = data.ruangan.strip()
    if not ruangan:
        raise HTTPException(status_code=400, detail="Lokasi kelas harus diisi")
    with pool.connection() as conn:
        if data.kode_mk:
            updated = conn.execute(
                """UPDATE pendaftaran_matkul_paket pmp
                   SET lokasi_offline = %s
                   FROM pendaftaran p
                   WHERE pmp.no_pendaftaran = p.no_pendaftaran
                     AND pmp.no_pendaftaran = %s AND pmp.kode_mk = %s
                     AND pmp.jenis_kelas = 'offline'
                     AND p.status IN ('lunas', 'selesai')
                   RETURNING pmp.kode_mk""",
                (ruangan, no, data.kode_mk),
            ).fetchone()
            if not updated:
                raise HTTPException(status_code=404, detail="Mata kuliah offline tidak ditemukan")
            return {
                "no_pendaftaran": no,
                "kode_mk": updated["kode_mk"],
                "ruangan": ruangan,
            }
        updated = conn.execute(
            """UPDATE pendaftaran_matkul_paket pmp
               SET lokasi_offline = %s
               FROM pendaftaran p
               WHERE pmp.no_pendaftaran = p.no_pendaftaran
                 AND pmp.no_pendaftaran = %s
                 AND pmp.jenis_kelas = 'offline'
                 AND p.status IN ('lunas', 'selesai')
               RETURNING pmp.kode_mk""",
            (ruangan, no),
        ).fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Kelas offline tidak ditemukan")
    return {"no_pendaftaran": no, "ruangan": ruangan}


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
            "SELECT count(*) AS n FROM ketersediaan_tutor WHERE no_pendaftaran = %s AND status = 'terpakai'", (no,)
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