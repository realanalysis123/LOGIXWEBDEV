# Panduan Proyek Backend LOGIX

Taruh file ini di folder proyek (sejajar dengan `.env`). Berikan juga `skema.sql` hasil
`pg_dump -U postgres -d logix --schema-only -f skema.sql` kepada alat pengkodean AI, supaya
yang dibaca adalah skema asli, bukan dugaan.

## Gambaran
LOGIX Education: layanan bimbingan belajar. Pelanggan memilih paket, materi, tutor, jadwal di
kalender, lalu membayar. Setelah lunas terbentuk kelas, jadwal, dan email ke tutor.

## Prinsip utama
- **Logika bisnis ada di fungsi dan trigger PostgreSQL.** Backend hanya: memeriksa siapa yang
  login, memanggil fungsi, menerjemahkan error. **Jangan menulis ulang** aturan harga, batas
  materi, batas peserta, atau batas sesi di Python.
- Fungsi database melempar `RAISE EXCEPTION` dengan pesan berbahasa Indonesia. Tangkap dan
  kembalikan pesannya ke pengguna dengan kode **400**, bukan 500.
- Satu transaksi per permintaan. Kalau satu fungsi gagal, semuanya dibatalkan.
- Rahasia hanya di `.env`. Jangan pernah menaruh password di kode atau di chat.

## Stack
Python 3.10+, FastAPI, psycopg 3 (`psycopg_pool`, `row_factory=dict_row`), pydantic-settings,
bcrypt, PyJWT, APScheduler, pytest. Tanpa ORM (hampir semua pekerjaan berupa `SELECT fungsi(...)`).

## Status saat ini
`app/main.py` sudah terhubung ke database (`GET /` dan `GET /paket` berjalan).
Jalankan: `python -m uvicorn app.main:app --reload --reload-dir app`

## Struktur yang dituju
```
app/ main.py  config.py  db.py  auth.py  schemas.py  tugas.py
     routers/ auth.py katalog.py kalender.py pendaftaran.py tutor.py admin.py modul.py
tests/
```

## Peran
- **pelanggan**: ada baris di tabel `pelanggan`.
- **tutor**: ada baris di tabel `tutor` dan `aktif = true`.
- **admin**: `anggota.is_admin = true`. Admin boleh merangkap tutor.
- Login: email + password, `anggota.password_hash` (bcrypt). Akun teman yang didaftarkan
  punya `password_hash` NULL (belum aktif) dan tidak boleh bisa login.

## Aturan bisnis (sudah dijaga database)
- Paket: `tipe_paket` (Privat 1, 2-3, 4-6, 7-10 orang) x `paket_sesi` (mode `reguler` atau `paham`).
  - `reguler`: 1 sesi = 2 materi, 2 sesi = 4, 3 sesi = 7.
  - `paham`: 1 sesi = 1 materi, sampai 7 sesi.
- Harga = `tarif_per_sesi` (per orang) x `jumlah_sesi` x jumlah peserta, dikurangi diskon referral.
- 1 sesi = 2 jam. Jam tersedia tutor 08.00-22.00 setiap hari (tabel `pola_jadwal_tutor`).
- Maksimal 2 sesi mengajar per tutor per hari (jam `ditahan` dan `terpakai` dihitung).
- Slot berstatus `ditahan` sampai `pendaftaran.batas_bayar`; lewat batas dilepas oleh
  `lepas_kedaluwarsa()`. Setelah lunas menjadi `terpakai`.
- Tutor menandai jam/hari yang tidak bisa (`libur`). Admin menutup satu hari penuh untuk semua
  tutor (`hari_libur`). Jam yang sudah dipesan tidak bisa diliburkan sepihak.
- Pemilihan jadwal: pelanggan memilih tanggal dulu, lalu jam.
- Alur status pendaftaran: draft -> menunggu_pembayaran -> lunas -> selesai
  (cabang: kedaluwarsa, batal).

## Fungsi database yang dipakai backend
| Fungsi | Kegunaan |
|---|---|
| `buat_pendaftaran(p_nim, p_tipe, p_sesi, p_tutor=NULL, p_referral=NULL)` | buat draft, mengembalikan no_pendaftaran |
| `pilih_materi(p_no, p_kode VARCHAR[])` | materi (batas dan kemampuan tutor dicek) |
| `tambah_peserta(p_no, p_nim, p_nama, p_prodi, p_email)` | teman (akun dibuat tanpa password) |
| `kalender_tanggal(p_tutor, p_awal, p_akhir)` | tanggal, total_slot, slot_bebas, warna (hijau/merah/penuh) |
| `kalender_jam(p_tutor, p_tanggal)` | waktu_mulai, waktu_selesai, status (tersedia/libur/ditahan/terpakai/penuh) |
| `ajukan_pendaftaran(p_no, p_tanggal DATE[], p_mulai TIME[], p_batas INTERVAL)` | tahan semua slot, hitung harga, mengembalikan harga_final |
| `konfirmasi_pembayaran(p_no, p_metode)` | lunas -> kelas, jadwal, antrian email; mengembalikan kelas_id |
| `batalkan_pendaftaran(p_no)` | batal sebelum lunas |
| `lepas_kedaluwarsa()` | lepas pesanan lewat batas bayar (jalankan tiap 1 menit) |
| `modul_pelanggan(p_nim)` | modul yang boleh diakses peserta (pendaftaran lunas/selesai) |
| `tandai_libur(p_tutor, p_tanggal, p_mulai=NULL)` / `hapus_libur(...)` | aksi tutor, mengembalikan jumlah jam |
| `tutup_tanggal(p_admin, p_tanggal, p_keterangan)` / `buka_tanggal(p_admin, p_tanggal)` | aksi admin |

Jumlah pasangan (tanggal, jam) di `ajukan_pendaftaran` harus **tepat sama** dengan jumlah sesi paket.

## Peta endpoint
| Endpoint | Siapa | Memanggil |
|---|---|---|
| `POST /auth/daftar` | publik | buat `anggota` dan `pelanggan`, hash password |
| `POST /auth/login` | semua | cek `anggota.password_hash`, keluarkan JWT |
| `POST /auth/lupa-password` | semua | mengantrekan kode reset satu kali ke email (berlaku 15 menit) |
| `POST /auth/reset-password` | semua | verifikasi kode dan simpan password baru |
| `GET /paket`, `/mata-kuliah`, `/tutor` | pelanggan | query biasa (`tutor_matkul` untuk mata kuliah tutor) |
| `GET /tutor/{nim}/kalender?awal&akhir` | pelanggan | `kalender_tanggal` |
| `GET /tutor/{nim}/kalender/{tanggal}` | pelanggan | `kalender_jam` |
| `POST /pendaftaran` | pelanggan | `buat_pendaftaran` + `pilih_materi` + `tambah_peserta` (satu transaksi) |
| `POST /pendaftaran/{no}/ajukan` | pemilik | `ajukan_pendaftaran` |
| `POST /pendaftaran/{no}/batal` | pemilik | `batalkan_pendaftaran` |
| `POST /pendaftaran/{no}/bayar` | admin | `konfirmasi_pembayaran` (transfer manual dulu; gateway menyusul) |
| `GET /saya/modul`, `GET /modul/{id}/unduh` | peserta | `modul_pelanggan`, cek akses, baru kirim file |
| `POST/DELETE /tutor/libur` | tutor | `tandai_libur`, `hapus_libur` |
| `POST/DELETE /admin/tutup-tanggal` | admin | `tutup_tanggal`, `buka_tanggal` |

## Tugas berkala
- `SELECT lepas_kedaluwarsa()` tiap 1 menit.
- `kirim_email_antrian.py` tiap 1-5 menit (membaca tabel `notifikasi_email`, status `antri`).
- Sebelum memakai endpoint reset password, jalankan `migrations/001_kode_reset_password.sql`
  pada database yang sesuai. Email reset dikirim melalui antrean `notifikasi_email`.
- Untuk mengirim email konfirmasi kelas ke pelanggan setelah pembayaran disetujui, jalankan
  `migrations/002_email_konfirmasi_pelanggan.sql` pada database yang sesuai. Notifikasi tutor
  dan admin tetap dikirim seperti sebelumnya. Untuk pendaftaran yang sudah lunas sebelum
  migrasi, jalankan `SELECT public.antrikan_email_pelanggan(<no_pendaftaran>);` satu kali.
- Untuk mengubah email tutor dan admin menjadi format detail kelas yang serupa dengan email
  pelanggan, jalankan `migrations/003_email_tutor_admin_serupa.sql`. Setiap admin menerima
  email ringkasan tersendiri (bukan lagi di-Cc pada email tutor).

## Keamanan
- Pelanggan hanya boleh melihat dan mengubah pendaftarannya sendiri (cek `pendaftaran.nim`).
- Peran dibaca dari database saat membuat token, jangan dipercaya dari input pengguna.
- Unduh modul: jangan beri alamat file langsung; cek `modul_pelanggan` dulu.
- Buat role database khusus aplikasi dengan izin terbatas (bukan `postgres`) sebelum produksi.
- Batasi percobaan login. Password selalu di-hash (bcrypt).
- `.env`, `.venv/`, `__pycache__/` masuk `.gitignore`.

## Urutan pengerjaan (satu langkah, uji, baru lanjut)
1. Login dan pembacaan peran dari token.
2. Katalog dan kalender (hanya membaca).
3. Alur pendaftaran sampai pembayaran. Skenario ujinya sama seperti `04_uji_alur_lengkap.sql`.
4. Aksi tutor dan admin.
5. Unduh modul, tugas berkala, pengiriman email.

## Cara menguji
Gunakan database uji terpisah, bukan `logix` yang asli. Setiap uji dibungkus transaksi yang
dibatalkan (rollback). Fungsi dan trigger sudah punya skenario uji di `04_uji_alur_lengkap.sql`.

## Hal yang belum ada
- Produk modul saja Rp 15.000 per modul (tanpa tutor) belum didukung skema.
- `modul.file_path` masih berisi `x`; perlu alamat file sebenarnya.
- Pengiriman email sungguhan belum diatur (SMTP).
- Konfirmasi pembayaran masih manual oleh admin.
