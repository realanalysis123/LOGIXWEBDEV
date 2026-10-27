import os
import smtplib

from dotenv import load_dotenv

load_dotenv()
host = os.environ.get("SMTP_HOST", "smtp.gmail.com")
user = os.environ["SMTP_USER"]
pw = os.environ["SMTP_PASSWORD"]
print("pengirim:", user, "| panjang App Password:", len(pw), "(harus 16, tanpa spasi)")

for port in (465, 587):
    print(f"\n--- port {port}")
    try:
        if port == 465:
            s = smtplib.SMTP_SSL(host, port, timeout=20)
            print("1. terhubung (SSL)  : ok")
        else:
            s = smtplib.SMTP(host, port, timeout=20)
            print("1. terhubung        : ok")
            s.ehlo()
            s.starttls()
            print("2. STARTTLS         : ok")
        s.ehlo()
        print("3. salam (EHLO)     : ok")
        s.login(user, pw)
        print("4. login            : ok  <- pengaturan ini BENAR, pakai port", port)
        s.quit()
    except Exception as e:
        print("   BERHENTI di langkah setelah baris terakhir 'ok':", repr(e))
        