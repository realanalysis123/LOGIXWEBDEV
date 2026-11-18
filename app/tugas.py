import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.db import pool

log = logging.getLogger("uvicorn.error")


def lepas_kedaluwarsa_job() -> None:
    try:
        with pool.connection() as conn:
            n = conn.execute("SELECT lepas_kedaluwarsa() AS n").fetchone()["n"]
        if n:
            log.info("Tugas otomatis: %s pendaftaran kedaluwarsa dilepas", n)
    except Exception:
        log.exception("Tugas lepas_kedaluwarsa gagal")


def kirim_email_job() -> None:
    try:
        import kirim_email_antrian          # skrip di folder proyek
        kirim_email_antrian.main(senyap=True)
    except Exception:
        log.exception("Tugas kirim email gagal")


def buat_penjadwal() -> BackgroundScheduler:
    penjadwal = BackgroundScheduler()
    penjadwal.add_job(lepas_kedaluwarsa_job, "interval", minutes=1, id="lepas",
                      max_instances=1, coalesce=True)
    penjadwal.add_job(kirim_email_job, "interval", seconds=10, id="email",
                      max_instances=1, coalesce=True)
    return penjadwal