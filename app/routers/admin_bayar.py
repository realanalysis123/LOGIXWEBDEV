from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import AnyHttpUrl, BaseModel, Field, field_validator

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


class RuanganKelas(BaseModel):
    ruangan: Literal[
        "Golden Corner",
        "Departemen Matematika",
        "Plaza Fisika",
        "Departemen Fisika",
    ]
    kode_mk: str | None = None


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
        legacy_rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, pj.nama AS penanggung_jawab,
                      tutor.nama AS tutor, ko.link_meeting, jadwal.ringkasan AS jadwal
               FROM pendaftaran p
               JOIN kelas_bimbel cb ON cb.no_pendaftaran = p.no_pendaftaran
               JOIN kelas_online ko ON ko.kelas_id = cb.kelas_id
               JOIN anggota pj ON pj.nim = p.nim
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT a.nama, ', ' ORDER BY a.nama) AS nama
                   FROM (
                       SELECT pmp.tutor_nim
                       FROM pendaftaran_matkul_paket pmp
                       WHERE pmp.no_pendaftaran = p.no_pendaftaran
                       UNION
                       SELECT p.tutor_nim
                   ) assigned
                   JOIN anggota a ON a.nim = assigned.tutor_nim
               ) tutor ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(
                              COALESCE(mk.nama_mk || ': ', '') ||
                              to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                              to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                              to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                              E'\n' ORDER BY k.tanggal, k.waktu_mulai
                          ) AS ringkasan
                   FROM ketersediaan_tutor k
                   LEFT JOIN mata_kuliah mk ON mk.kode_mk = k.kode_mk
                   WHERE k.no_pendaftaran = p.no_pendaftaran AND k.status = 'terpakai'
               ) jadwal ON true
               WHERE cb.jenis = 'online' AND p.status IN ('lunas', 'selesai')
                 AND NOT EXISTS (
                     SELECT 1 FROM pendaftaran_matkul_paket pmp
                     WHERE pmp.no_pendaftaran = p.no_pendaftaran
                 )
               ORDER BY p.no_pendaftaran DESC"""
        ).fetchall()
        per_course_rows = conn.execute(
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
                              E'\\n' ORDER BY k.tanggal, k.waktu_mulai
                          ) AS ringkasan
                   FROM ketersediaan_tutor k
                   WHERE k.no_pendaftaran = p.no_pendaftaran
                     AND k.kode_mk = pmp.kode_mk AND k.status = 'terpakai'
               ) jadwal ON true
               WHERE pmp.jenis_kelas = 'online'
                 AND p.status IN ('lunas', 'selesai')
               ORDER BY p.no_pendaftaran DESC, mk.nama_mk"""
        ).fetchall()
    return [*per_course_rows, *legacy_rows]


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
        kelas = conn.execute(
            """SELECT cb.kelas_id
               FROM pendaftaran p
               JOIN kelas_bimbel cb ON cb.no_pendaftaran = p.no_pendaftaran
               WHERE p.no_pendaftaran = %s
                 AND p.status IN ('lunas', 'selesai') AND cb.jenis = 'online'""",
            (no,),
        ).fetchone()
        if not kelas:
            raise HTTPException(status_code=404, detail="Kelas online tidak ditemukan")
        updated = conn.execute(
            """UPDATE kelas_online SET link_meeting = %s
               WHERE kelas_id = %s RETURNING kelas_id""",
            (str(data.link_meeting), kelas["kelas_id"]),
        ).fetchone()
        if not updated:
            raise HTTPException(status_code=409, detail="Data kelas online belum tersedia")
    return {"no_pendaftaran": no, "link_meeting": str(data.link_meeting)}


@router.get("/kelas/offline")
def daftar_kelas_offline():
    with pool.connection() as conn:
        legacy_rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, pj.nama AS penanggung_jawab,
                      tutor.nama AS tutor, ko.ruangan, jadwal.ringkasan AS jadwal
               FROM pendaftaran p
               JOIN kelas_bimbel cb ON cb.no_pendaftaran = p.no_pendaftaran
               JOIN kelas_offline ko ON ko.kelas_id = cb.kelas_id
               JOIN anggota pj ON pj.nim = p.nim
               LEFT JOIN LATERAL (
                   SELECT string_agg(DISTINCT a.nama, ', ' ORDER BY a.nama) AS nama
                   FROM (
                       SELECT pmp.tutor_nim
                       FROM pendaftaran_matkul_paket pmp
                       WHERE pmp.no_pendaftaran = p.no_pendaftaran
                       UNION
                       SELECT p.tutor_nim
                   ) assigned
                   JOIN anggota a ON a.nim = assigned.tutor_nim
               ) tutor ON true
               LEFT JOIN LATERAL (
                   SELECT string_agg(
                              COALESCE(mk.nama_mk || ': ', '') ||
                              to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                              to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                              to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                              E'\n' ORDER BY k.tanggal, k.waktu_mulai
                          ) AS ringkasan
                   FROM ketersediaan_tutor k
                   LEFT JOIN mata_kuliah mk ON mk.kode_mk = k.kode_mk
                   WHERE k.no_pendaftaran = p.no_pendaftaran AND k.status = 'terpakai'
               ) jadwal ON true
               WHERE cb.jenis = 'offline' AND p.status IN ('lunas', 'selesai')
                 AND NOT EXISTS (
                     SELECT 1 FROM pendaftaran_matkul_paket pmp
                     WHERE pmp.no_pendaftaran = p.no_pendaftaran
                 )
               ORDER BY p.no_pendaftaran DESC"""
        ).fetchall()
        per_course_rows = conn.execute(
            """SELECT p.no_pendaftaran, p.status, pj.nama AS penanggung_jawab,
                      a.nama AS tutor,
                      COALESCE(pmp.ruangan, pmp.lokasi_offline) AS ruangan,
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
                              E'\\n' ORDER BY k.tanggal, k.waktu_mulai
                          ) AS ringkasan
                   FROM ketersediaan_tutor k
                   WHERE k.no_pendaftaran = p.no_pendaftaran
                     AND k.kode_mk = pmp.kode_mk AND k.status = 'terpakai'
               ) jadwal ON true
               WHERE pmp.jenis_kelas = 'offline'
                 AND p.status IN ('lunas', 'selesai')
               ORDER BY p.no_pendaftaran DESC, mk.nama_mk"""
        ).fetchall()
    return [*per_course_rows, *legacy_rows]


@router.patch("/kelas/offline/{no}/ruangan")
def simpan_ruangan_kelas(no: int, data: RuanganKelas):
    ruangan = data.ruangan.strip()
    if not ruangan:
        raise HTTPException(status_code=400, detail="Lokasi kelas harus diisi")
    with pool.connection() as conn:
        if data.kode_mk:
            updated = conn.execute(
                """UPDATE pendaftaran_matkul_paket pmp
                   SET ruangan = %s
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
        kelas = conn.execute(
            """SELECT cb.kelas_id
               FROM pendaftaran p
               JOIN kelas_bimbel cb ON cb.no_pendaftaran = p.no_pendaftaran
               WHERE p.no_pendaftaran = %s
                 AND p.status IN ('lunas', 'selesai') AND cb.jenis = 'offline'""",
            (no,),
        ).fetchone()
        if not kelas:
            raise HTTPException(status_code=404, detail="Kelas offline tidak ditemukan")
        updated = conn.execute(
            """UPDATE kelas_offline SET ruangan = %s
               WHERE kelas_id = %s RETURNING kelas_id""",
            (ruangan, kelas["kelas_id"]),
        ).fetchone()
        if not updated:
            raise HTTPException(status_code=409, detail="Data kelas offline belum tersedia")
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