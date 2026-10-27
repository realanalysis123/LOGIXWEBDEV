import getpass

import bcrypt
import psycopg

from app.db import settings

email = input("Email akun: ").strip()
pw = getpass.getpass("Password baru (tidak terlihat saat mengetik): ")
if len(pw) < 8:
    raise SystemExit("Password minimal 8 karakter.")
if pw != getpass.getpass("Ulangi password: "):
    raise SystemExit("Dua password tidak sama.")

hash_baru = bcrypt.hashpw(pw.encode()[:72], bcrypt.gensalt()).decode()
with psycopg.connect(settings.database_url) as conn:
    n = conn.execute(
        "UPDATE anggota SET password_hash = %s WHERE lower(email) = lower(%s)",
        (hash_baru, email),
    ).rowcount
print("Berhasil diperbarui:", n, "akun" if n else "(email tidak ditemukan, tidak ada yang diubah)")