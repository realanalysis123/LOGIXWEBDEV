"""
LOGIX Education - pengirim email dari antrian (tabel notifikasi_email).

Pengaturan dibaca dari file .env di folder tempat skrip dijalankan:
    DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/logix
    SMTP_HOST=smtp.gmail.com
    SMTP_PORT=465            # 465 = SSL, 587 = STARTTLS
    SMTP_USER=alamat-pengirim@gmail.com
    SMTP_PASSWORD=app-password-16-huruf     # App Password, BUKAN password akun
    # SMTP_SECURE=ssl|starttls|none  (otomatis: 465 -> ssl, selain itu -> starttls)

Cara pakai:
    python kirim_email_antrian.py
Uji tanpa mengirim email sungguhan:
    set SMTP_DRY_RUN=1   (PowerShell: $env:SMTP_DRY_RUN="1")

Jalankan berkala (Task Scheduler Windows / cron), misalnya tiap 1-5 menit.
Email yang gagal dicoba ulang sampai MAKS_PERCOBAAN kali, lalu ditandai 'gagal'.
Pendaftaran tidak ikut gagal kalau email bermasalah, karena email hanya antrian.
"""
import os
import smtplib
import sys
from email.message import EmailMessage

import psycopg
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.environ["DATABASE_URL"]
SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
SMTP_SECURE = os.environ.get("SMTP_SECURE", "ssl" if SMTP_PORT == 465 else "starttls")
DRY_RUN = os.environ.get("SMTP_DRY_RUN") == "1"
MAKS_PERCOBAAN = 3
BATCH = 20


def buat_pesan(kepada: str, cc: str | None, subjek: str, isi: str) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = SMTP_USER or "dry-run@logix.local"
    msg["To"] = kepada
    if cc:
        msg["Cc"] = cc
    msg["Subject"] = subjek
    msg.set_content(isi, charset="utf-8")
    return msg


def buka_koneksi() -> smtplib.SMTP:
    if SMTP_SECURE == "ssl":
        server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=30)
    else:
        server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
        server.ehlo()
        if SMTP_SECURE == "starttls":
            server.starttls()
            server.ehlo()
    if SMTP_USER and SMTP_PASSWORD:
        server.login(SMTP_USER, SMTP_PASSWORD)
    return server


def kirim(server, msg: EmailMessage) -> None:
    if DRY_RUN:
        print(f"[DRY-RUN] To={msg['To']} Cc={msg.get('Cc', '-')} Subject={msg['Subject']}")
        return
    server.send_message(msg)   # mengirim ke To dan Cc sekaligus


def main(senyap: bool = False) -> int:
    terkirim = gagal = 0
    with psycopg.connect(DATABASE_URL) as conn:
        # SKIP LOCKED: aman kalau skrip ini kebetulan berjalan dua kali bersamaan
        rows = conn.execute(
            """SELECT id, kepada, cc, subjek, isi, percobaan
               FROM notifikasi_email
               WHERE status = 'antri'
               ORDER BY id
               LIMIT %s
               FOR UPDATE SKIP LOCKED""",
            (BATCH,),
        ).fetchall()
        if not rows:
            if not senyap:
              print("Tidak ada email di antrian.")
            return 0

        server = None
        if not DRY_RUN:
            try:
                server = buka_koneksi()
            except Exception as e:                           # noqa: BLE001
                print(f"Gagal terhubung ke SMTP ({SMTP_HOST}:{SMTP_PORT}, {SMTP_SECURE}): {e}")
                print("Email tetap di antrian. Periksa host, port, mode, dan App Password.")
                return 2

        try:
            for id_, kepada, cc, subjek, isi, percobaan in rows:
                try:
                    kirim(server, buat_pesan(kepada, cc, subjek, isi))
                    conn.execute(
                        "UPDATE notifikasi_email SET status='terkirim', terkirim_pada=now(), "
                        "percobaan=percobaan+1, galat=NULL WHERE id=%s", (id_,))
                    terkirim += 1
                except Exception as e:                       # noqa: BLE001
                    status = "gagal" if percobaan + 1 >= MAKS_PERCOBAAN else "antri"
                    conn.execute(
                        "UPDATE notifikasi_email SET status=%s, percobaan=percobaan+1, galat=%s "
                        "WHERE id=%s", (status, str(e)[:500], id_))
                    gagal += 1
        finally:
            if server:
                server.quit()

    print(f"Selesai: {terkirim} terkirim, {gagal} gagal.")
    return 0 if gagal == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
