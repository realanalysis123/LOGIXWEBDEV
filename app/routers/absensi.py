from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth import pengguna_saat_ini, wajib_admin, wajib_tutor
from app.db import pool

router = APIRouter(tags=["absensi"])


class StatusAbsensi(BaseModel):
    status: Literal["hadir", "izin", "sakit", "alpa"]


def _rentang_tanggal(awal: date | None, akhir: date | None) -> tuple[date, date]:
    hari_ini = date.today()
    mulai = awal or hari_ini - timedelta(days=90)
    selesai = akhir or hari_ini + timedelta(days=275)
    if selesai < mulai:
        raise HTTPException(status_code=400, detail="Tanggal akhir lebih awal dari tanggal awal")
    if (selesai - mulai).days > 366:
        raise HTTPException(status_code=400, detail="Rentang maksimal 366 hari")
    return mulai, selesai


def _daftar_absensi(
    conn,
    *,
    awal: date | None = None,
    akhir: date | None = None,
    tutor_nim: str | None = None,
    peserta_nim: str | None = None,
    pelanggan_nim: str | None = None,
):
    conditions = ["p.status IN ('lunas', 'selesai')"]
    params: dict = {}
    if awal is not None:
        conditions.append("j.tanggal >= %(awal)s")
        params["awal"] = awal
    if akhir is not None:
        conditions.append("j.tanggal <= %(akhir)s")
        params["akhir"] = akhir
    if tutor_nim is not None:
        conditions.append("kt.tutor_nim = %(tutor_nim)s")
        params["tutor_nim"] = tutor_nim
    if peserta_nim is not None:
        conditions.append("pp.nim = %(peserta_nim)s")
        params["peserta_nim"] = peserta_nim
    if pelanggan_nim is not None:
        conditions.append("(p.nim = %(pelanggan_nim)s OR pp.nim = %(pelanggan_nim)s)")
        params["pelanggan_nim"] = pelanggan_nim

    rows = conn.execute(
        f"""SELECT j.jadwal_id, p.no_pendaftaran, j.tanggal, j.waktu_mulai,
                   j.waktu_selesai, kt.kode_mk, mk.nama_mk,
                   tutor.nama AS nama_tutor,
                   pp.nim AS peserta_nim, peserta.nama AS peserta_nama,
                   peserta.prodi AS peserta_prodi, ab.status_hadir
            FROM jadwal j
            JOIN kelas_bimbel kb ON kb.kelas_id = j.kelas_id
            JOIN pendaftaran p ON p.no_pendaftaran = kb.no_pendaftaran
            JOIN ketersediaan_tutor kt
              ON kt.slot_id = j.slot_id AND kt.status = 'terpakai'
            JOIN peserta_pendaftaran pp ON pp.no_pendaftaran = p.no_pendaftaran
            JOIN anggota peserta ON peserta.nim = pp.nim
            LEFT JOIN mata_kuliah mk ON mk.kode_mk = kt.kode_mk
            LEFT JOIN anggota tutor ON tutor.nim = kt.tutor_nim
            LEFT JOIN absensi ab
              ON ab.jadwal_id = j.jadwal_id AND ab.nim = pp.nim
            WHERE {" AND ".join(conditions)}
            ORDER BY j.tanggal DESC, j.waktu_mulai DESC,
                     p.no_pendaftaran, peserta.nama""",
        params,
    ).fetchall()

    sessions: dict[int, dict] = {}
    for row in rows:
        jadwal_id = row["jadwal_id"]
        session = sessions.setdefault(
            jadwal_id,
            {
                "jadwal_id": jadwal_id,
                "no_pendaftaran": row["no_pendaftaran"],
                "tanggal": row["tanggal"],
                "waktu_mulai": row["waktu_mulai"],
                "waktu_selesai": row["waktu_selesai"],
                "kode_mk": row["kode_mk"],
                "nama_mk": row["nama_mk"],
                "tutor": row["nama_tutor"],
                "peserta": [],
            },
        )
        session["peserta"].append(
            {
                "nim": row["peserta_nim"],
                "nama": row["peserta_nama"],
                "prodi": row["peserta_prodi"],
                "status": row["status_hadir"],
            }
        )
    return list(sessions.values())


@router.get("/absensi/saya")
def absensi_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        return _daftar_absensi(conn, pelanggan_nim=pengguna["nim"])


@router.get("/tutor/absensi")
def absensi_tutor(
    awal: date | None = None,
    akhir: date | None = None,
    tutor: dict = Depends(wajib_tutor),
):
    mulai, selesai = _rentang_tanggal(awal, akhir)
    with pool.connection() as conn:
        return _daftar_absensi(
            conn,
            awal=mulai,
            akhir=selesai,
            tutor_nim=tutor["nim"],
        )


def _simpan_absensi(conn, jadwal_id: int, nim: str, status: str) -> dict:
    peserta = conn.execute(
        """SELECT 1
           FROM jadwal j
           JOIN kelas_bimbel kb ON kb.kelas_id = j.kelas_id
           JOIN pendaftaran p ON p.no_pendaftaran = kb.no_pendaftaran
           JOIN peserta_pendaftaran pp ON pp.no_pendaftaran = p.no_pendaftaran
           WHERE j.jadwal_id = %s AND pp.nim = %s
             AND p.status IN ('lunas', 'selesai')""",
        (jadwal_id, nim),
    ).fetchone()
    if not peserta:
        raise HTTPException(status_code=404, detail="Peserta tidak terdaftar pada jadwal ini")

    conn.execute(
        """INSERT INTO absensi (jadwal_id, nim, status_hadir)
           VALUES (%s, %s, %s)
           ON CONFLICT (nim, jadwal_id)
           DO UPDATE SET status_hadir = EXCLUDED.status_hadir""",
        (jadwal_id, nim, status),
    )
    return {"jadwal_id": jadwal_id, "nim": nim, "status": status}


@router.patch("/tutor/absensi/{jadwal_id}/{nim}")
def ubah_absensi_tutor(
    jadwal_id: int,
    nim: str,
    data: StatusAbsensi,
    tutor: dict = Depends(wajib_tutor),
):
    with pool.connection() as conn:
        jadwal = conn.execute(
            """SELECT j.jadwal_id
               FROM jadwal j
               JOIN kelas_bimbel kb ON kb.kelas_id = j.kelas_id
               JOIN pendaftaran p ON p.no_pendaftaran = kb.no_pendaftaran
               JOIN ketersediaan_tutor kt
                 ON kt.slot_id = j.slot_id AND kt.status = 'terpakai'
               WHERE j.jadwal_id = %s AND kt.tutor_nim = %s
                 AND p.status IN ('lunas', 'selesai')""",
            (jadwal_id, tutor["nim"]),
        ).fetchone()
        if not jadwal:
            raise HTTPException(status_code=404, detail="Jadwal tidak ditemukan")

        return _simpan_absensi(conn, jadwal_id, nim, data.status)


@router.get("/admin/absensi", dependencies=[Depends(wajib_admin)])
def absensi_admin(awal: date | None = None, akhir: date | None = None):
    mulai, selesai = _rentang_tanggal(awal, akhir)
    with pool.connection() as conn:
        return _daftar_absensi(conn, awal=mulai, akhir=selesai)


@router.patch("/admin/absensi/{jadwal_id}/{nim}")
def ubah_absensi_admin(
    jadwal_id: int,
    nim: str,
    data: StatusAbsensi,
    admin: dict = Depends(wajib_admin),
):
    with pool.connection() as conn:
        return _simpan_absensi(conn, jadwal_id, nim, data.status)
