from datetime import date, time
import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import pengguna_saat_ini
from app.db import pool

router = APIRouter(tags=["pendaftaran"])


class PesertaBaru(BaseModel):
    nim: str
    nama: str
    prodi: str
    email: str


class PendaftaranBaru(BaseModel):
    tipe_paket_id: int
    paket_sesi_id: int
    tutor_nim: str | None = None
    kode_referral: str | None = None
    kode_mk: list[str] = Field(min_length=1)
    peserta_tambahan: list[PesertaBaru] = Field(default=[], max_length=9)


@router.post("/pendaftaran", status_code=201)
def buat_pendaftaran(data: PendaftaranBaru, pengguna: dict = Depends(pengguna_saat_ini)):
    if not pengguna["is_pelanggan"]:
        raise HTTPException(status_code=403, detail="Hanya untuk pelanggan")
    with pool.connection() as conn:
        try:
            no = conn.execute(
                "SELECT buat_pendaftaran(%s, %s, %s, %s, %s) AS no",
                (pengguna["nim"], data.tipe_paket_id, data.paket_sesi_id,
                 data.tutor_nim, data.kode_referral),
            ).fetchone()["no"]
            conn.execute("SELECT pilih_materi(%s, %s)", (no, data.kode_mk))
            for p in data.peserta_tambahan:
                conn.execute(
                    "SELECT tambah_peserta(%s, %s, %s, %s, %s)",
                    (no, p.nim, p.nama, p.prodi, p.email),
                )
        except psycopg.errors.RaiseException as e:      # aturan bisnis dari database
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        except psycopg.errors.IntegrityError:           # data tidak cocok (id salah, email dobel, dll)
            raise HTTPException(status_code=400, detail="Data tidak valid atau sudah terdaftar")
        ringkasan = conn.execute(
            """SELECT p.no_pendaftaran, p.status,
                      (SELECT count(*) FROM peserta_pendaftaran WHERE no_pendaftaran = p.no_pendaftaran) AS jumlah_peserta,
                      (SELECT count(*) FROM pendaftaran_matkul WHERE no_pendaftaran = p.no_pendaftaran) AS jumlah_materi
               FROM pendaftaran p WHERE p.no_pendaftaran = %s""",
            (no,),
        ).fetchone()
    return ringkasan

class Sesi(BaseModel):
    tanggal: date
    jam_mulai: time


class Pengajuan(BaseModel):
    sesi: list[Sesi] = []     # kosong hanya untuk pendaftaran tanpa tutor


@router.post("/pendaftaran/{no}/ajukan")
def ajukan_pendaftaran(no: int, data: Pengajuan, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        pemilik = conn.execute(
            "SELECT nim FROM pendaftaran WHERE no_pendaftaran = %s", (no,)
        ).fetchone()
        if not pemilik or pemilik["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        try:
            conn.execute(
                "SELECT ajukan_pendaftaran(%s, %s, %s)",
                (no, [s.tanggal for s in data.sesi], [s.jam_mulai for s in data.sesi]),
            )
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
        hasil = conn.execute(
            """SELECT no_pendaftaran, status, harga_awal, harga_final, batas_bayar
               FROM pendaftaran WHERE no_pendaftaran = %s""",
            (no,),
        ).fetchone()
        hasil["jadwal"] = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s ORDER BY tanggal, waktu_mulai""",
            (no,),
        ).fetchall()
    return hasil

def _ambil_akses(conn, no: int, nim: str):
    # data pendaftaran + apakah pengguna ini penanggung jawabnya; None kalau bukan pesertanya
    return conn.execute(
        """SELECT p.no_pendaftaran, p.status, p.tanggal_daftar, p.harga_awal, p.harga_final,
                  p.batas_bayar, p.kode_referral, tp.nama_tipe, ps.jumlah_sesi, ps.mode,
                  tt.nama AS tutor, (p.nim = %(nim)s) AS penanggung_jawab
           FROM pendaftaran p
           JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
           JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
           LEFT JOIN anggota tt ON tt.nim = p.tutor_nim
           WHERE p.no_pendaftaran = %(no)s
             AND (p.nim = %(nim)s OR EXISTS (SELECT 1 FROM peserta_pendaftaran x
                                             WHERE x.no_pendaftaran = p.no_pendaftaran AND x.nim = %(nim)s))""",
        {"no": no, "nim": nim},
    ).fetchone()


@router.get("/pendaftaran/saya")
def pendaftaran_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")          # supaya status yang kedaluwarsa akurat
        return conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.tanggal_daftar, p.harga_final, p.batas_bayar,
                      tp.nama_tipe, ps.jumlah_sesi, ps.mode, tt.nama AS tutor,
                      CASE WHEN p.nim = %(nim)s THEN 'penanggung jawab' ELSE 'peserta' END AS peran
               FROM pendaftaran p
               JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
               JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
               LEFT JOIN anggota tt ON tt.nim = p.tutor_nim
               WHERE p.nim = %(nim)s OR EXISTS (SELECT 1 FROM peserta_pendaftaran x
                                                WHERE x.no_pendaftaran = p.no_pendaftaran AND x.nim = %(nim)s)
               ORDER BY p.no_pendaftaran DESC""",
            {"nim": pengguna["nim"]},
        ).fetchall()


@router.get("/pendaftaran/{no}")
def detail_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        hasil = _ambil_akses(conn, no, pengguna["nim"])
        if not hasil:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        hasil["peserta"] = conn.execute(
            """SELECT a.nim, a.nama, a.prodi FROM peserta_pendaftaran pp
               JOIN anggota a ON a.nim = pp.nim WHERE pp.no_pendaftaran = %s ORDER BY a.nama""", (no,)
        ).fetchall()
        hasil["materi"] = conn.execute(
            """SELECT mk.kode_mk, mk.nama_mk FROM pendaftaran_matkul pm
               JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk WHERE pm.no_pendaftaran = %s ORDER BY mk.kode_mk""", (no,)
        ).fetchall()
        hasil["jadwal"] = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai, status FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s ORDER BY tanggal, waktu_mulai""", (no,)
        ).fetchall()
        if hasil["penanggung_jawab"]:        # status pembayaran hanya untuk penanggung jawab
            hasil["bukti"] = conn.execute(
                """SELECT bukti_id, status, catatan_admin, diunggah FROM bukti_pembayaran
                   WHERE no_pendaftaran = %s ORDER BY bukti_id""", (no,)
            ).fetchall()
    return hasil


@router.post("/pendaftaran/{no}/batal")
def batal_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        pemilik = conn.execute("SELECT nim FROM pendaftaran WHERE no_pendaftaran = %s", (no,)).fetchone()
        if not pemilik or pemilik["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        try:
            conn.execute("SELECT batalkan_pendaftaran(%s)", (no,))
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
    return {"no_pendaftaran": no, "status": "batal"}

def _ambil_akses(conn, no: int, nim: str):
    # data pendaftaran + apakah pengguna ini penanggung jawabnya; None kalau bukan pesertanya
    return conn.execute(
        """SELECT p.no_pendaftaran, p.status, p.tanggal_daftar, p.harga_awal, p.harga_final,
                  p.batas_bayar, p.kode_referral, tp.nama_tipe, ps.jumlah_sesi, ps.mode,
                  tt.nama AS tutor, (p.nim = %(nim)s) AS penanggung_jawab
           FROM pendaftaran p
           JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
           JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
           LEFT JOIN anggota tt ON tt.nim = p.tutor_nim
           WHERE p.no_pendaftaran = %(no)s
             AND (p.nim = %(nim)s OR EXISTS (SELECT 1 FROM peserta_pendaftaran x
                                             WHERE x.no_pendaftaran = p.no_pendaftaran AND x.nim = %(nim)s))""",
        {"no": no, "nim": nim},
    ).fetchone()


@router.get("/pendaftaran/saya")
def pendaftaran_saya(pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")          # supaya status yang kedaluwarsa akurat
        return conn.execute(
            """SELECT p.no_pendaftaran, p.status, p.tanggal_daftar, p.harga_final, p.batas_bayar,
                      tp.nama_tipe, ps.jumlah_sesi, ps.mode, tt.nama AS tutor,
                      CASE WHEN p.nim = %(nim)s THEN 'penanggung jawab' ELSE 'peserta' END AS peran
               FROM pendaftaran p
               JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
               JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
               LEFT JOIN anggota tt ON tt.nim = p.tutor_nim
               WHERE p.nim = %(nim)s OR EXISTS (SELECT 1 FROM peserta_pendaftaran x
                                                WHERE x.no_pendaftaran = p.no_pendaftaran AND x.nim = %(nim)s)
               ORDER BY p.no_pendaftaran DESC""",
            {"nim": pengguna["nim"]},
        ).fetchall()


@router.get("/pendaftaran/{no}")
def detail_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        conn.execute("SELECT lepas_kedaluwarsa()")
        hasil = _ambil_akses(conn, no, pengguna["nim"])
        if not hasil:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        hasil["peserta"] = conn.execute(
            """SELECT a.nim, a.nama, a.prodi FROM peserta_pendaftaran pp
               JOIN anggota a ON a.nim = pp.nim WHERE pp.no_pendaftaran = %s ORDER BY a.nama""", (no,)
        ).fetchall()
        hasil["materi"] = conn.execute(
            """SELECT mk.kode_mk, mk.nama_mk FROM pendaftaran_matkul pm
               JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk WHERE pm.no_pendaftaran = %s ORDER BY mk.kode_mk""", (no,)
        ).fetchall()
        hasil["jadwal"] = conn.execute(
            """SELECT tanggal, waktu_mulai, waktu_selesai, status FROM ketersediaan_tutor
               WHERE no_pendaftaran = %s ORDER BY tanggal, waktu_mulai""", (no,)
        ).fetchall()
        if hasil["penanggung_jawab"]:        # status pembayaran hanya untuk penanggung jawab
            hasil["bukti"] = conn.execute(
                """SELECT bukti_id, status, catatan_admin, diunggah FROM bukti_pembayaran
                   WHERE no_pendaftaran = %s ORDER BY bukti_id""", (no,)
            ).fetchall()
    return hasil


@router.post("/pendaftaran/{no}/batal")
def batal_pendaftaran(no: int, pengguna: dict = Depends(pengguna_saat_ini)):
    with pool.connection() as conn:
        pemilik = conn.execute("SELECT nim FROM pendaftaran WHERE no_pendaftaran = %s", (no,)).fetchone()
        if not pemilik or pemilik["nim"] != pengguna["nim"]:
            raise HTTPException(status_code=404, detail="Pendaftaran tidak ditemukan")
        try:
            conn.execute("SELECT batalkan_pendaftaran(%s)", (no,))
        except psycopg.errors.RaiseException as e:
            raise HTTPException(status_code=400, detail=e.diag.message_primary)
    return {"no_pendaftaran": no, "status": "batal"}