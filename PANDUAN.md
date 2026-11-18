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
- Setelah migrasi 011, tutor, paket sesi, materi, dan jadwal dipilih tersendiri untuk setiap
  mata kuliah. Harga sebelum diskon adalah jumlah biaya semua paket mata kuliah tersebut.
- Setelah migrasi 012, pilihan format online/offline dan lokasi tentatif juga tersimpan per mata
  kuliah; admin mengelola tautan Zoom dan lokasi akhir per mata kuliah.
- 1 sesi = 2 jam. Pelanggan dapat memilih jam mulai setiap 1 jam dari pukul 08.00
  sampai 20.00 apabila seluruh sesi berada di dalam ketersediaan tutor (tabel
  `pola_jadwal_tutor`) dan tidak berbenturan dengan jadwal lain.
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
| `GET /tutor/{nim}/kalender?awal&akhir` | tanggal, jumlah waktu mulai yang tersedia, rentang jam mulai |
| `GET /tutor/{nim}/kalender/{tanggal}` | pilihan jam mulai per jam dengan durasi sesi 2 jam |
| `ajukan_pendaftaran(p_no, p_tanggal DATE[], p_mulai TIME[], p_batas INTERVAL)` | tahan slot jadwal format lama, hitung harga |
| `ajukan_pendaftaran_per_matkul(p_no, p_sesi JSONB, p_batas INTERVAL)` | tahan slot per mata kuliah, jumlahkan harga paket, mengembalikan harga_final |
| `konfirmasi_pembayaran(p_no, p_metode)` | lunas -> kelas, jadwal, antrian email; mengembalikan kelas_id |
| `batalkan_pendaftaran(p_no)` | batal sebelum lunas |
| `lepas_kedaluwarsa()` | lepas pesanan lewat batas bayar (jalankan tiap 1 menit) |
| `modul_pelanggan(p_nim)` | modul yang boleh diakses peserta (pendaftaran lunas/selesai) |
| `tandai_libur(p_tutor, p_tanggal, p_mulai=NULL)` / `hapus_libur(...)` | aksi tutor, mengembalikan jumlah jam |
| `tutup_tanggal(p_admin, p_tanggal, p_keterangan)` / `buka_tanggal(p_admin, p_tanggal)` | aksi admin |

Jumlah jadwal untuk setiap mata kuliah di `ajukan_pendaftaran_per_matkul` harus **tepat sama**
dengan jumlah sesi paket mata kuliah tersebut.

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
| `GET /modul/katalog?kode_mk=...` | pelanggan | katalog sub-materi tanpa membuka file modul |
| `GET /saya/modul`, `GET /modul/{id}/unduh` | peserta/tutor | peserta melihat materi terpilih; tutor melihat dan mengunduh semua modul mata kuliah yang diajar |
| `GET /pendaftaran/saya`, `GET /pendaftaran/{no}` | pemilik/peserta | melihat status pendaftaran dan detail kelas, termasuk lokasi atau tautan Zoom setelah tersedia |
| `GET /absensi/saya` | pelanggan | melihat absensi sesi kelas miliknya |
| `GET /tutor/absensi`, `PATCH /tutor/absensi/{jadwal_id}/{nim}` | tutor penugas | melihat sesi dalam rentang tanggal dan mencatat/mengubah status peserta |
| `GET /admin/absensi`, `PATCH /admin/absensi/{jadwal_id}/{nim}` | admin | melihat dan mengubah absensi sesi dalam rentang tanggal |
| `GET /ulasan` | publik | melihat maksimal 12 testimoni yang telah disetujui admin |
| `GET /ulasan/saya`, `POST /ulasan` | pengguna/pelanggan | melihat ulasan sendiri dan mengirim satu ulasan yang menunggu moderasi |
| `GET /admin/ulasan?status=menunggu`, `PATCH /admin/ulasan/{ulasan_id}` | admin | meninjau, menyetujui, atau menolak ulasan |
| `GET /tutor/kelas?tanggal=YYYY-MM-DD` | tutor | ringkasan kelas lunas yang akan diajar (detail email, peserta, materi, jadwal, penanggung jawab, dan pembayaran); tanggal opsional |
| `GET /admin/kelas/online`, `PATCH /admin/kelas/online/{no}/link-meeting` | admin | jadwalkan dan simpan tautan Zoom kelas online |
| `GET /admin/kelas/offline`, `PATCH /admin/kelas/offline/{no}/ruangan` | admin | pilih lokasi kelas offline dari daftar yang tersedia |
| `GET /tutor/libur/kalender-saya?awal&akhir` | tutor | kalender jam kerja, jadwal terpesan, dan jam yang diliburkan tutor |
| `POST/DELETE /tutor/libur/rentang` | tutor | blokir/buka slot sesi dua jam yang seluruhnya berada di dalam rentang waktu yang dipilih |
| `POST /pendaftaran` | pelanggan | `buat_pendaftaran` + simpan jenis/lokasi kelas + pilihan tutor/paket dan materi per mata kuliah + peserta (satu transaksi) |
| `POST /pendaftaran/{no}/ajukan` | pemilik | `ajukan_pendaftaran` untuk format lama atau `ajukan_pendaftaran_per_matkul` untuk format per mata kuliah |
| `POST /pendaftaran/{no}/batal` | pemilik | `batalkan_pendaftaran` |
| `POST /pendaftaran/{no}/bayar` | admin | `konfirmasi_pembayaran` (transfer manual dulu; gateway menyusul) |
| `POST/DELETE /tutor/libur` | tutor | `tandai_libur`, `hapus_libur` |
| `GET/POST/DELETE /admin/tutup-tanggal` | admin | lihat tanggal tertutup, tutup tanggal untuk semua pelanggan, atau buka kembali tanggal |
| `POST /referral/cek` | pelanggan | validasi kode referral (aktif, belum kedaluwarsa, kuota tersedia) sebelum submit |
| `GET/POST /admin/referral`, `POST /admin/referral/batch`, `PATCH/DELETE /admin/referral/{kode}` | admin | buat kode referral (tunggal/batch), kelola kuota/status, dan pantau pemakaian |

## Tugas berkala
- `SELECT lepas_kedaluwarsa()` tiap 1 menit.
- Layanan otomatis memeriksa antrean `notifikasi_email` setiap 10 detik; pengiriman aktual
  tetap bergantung pada koneksi SMTP dan penyedia email.
- Sebelum memakai endpoint reset password, jalankan `migrations/001_kode_reset_password.sql`
  pada database yang sesuai. Email reset dikirim melalui antrean `notifikasi_email`.
- Untuk mendukung pilihan jam mulai setiap 1 jam dan mencegah jadwal yang berbenturan,
  jalankan `migrations/004_jadwal_mulai_per_jam.sql` pada database yang sesuai.
- Untuk mengirim email konfirmasi kelas ke pelanggan setelah pembayaran disetujui, jalankan
  `migrations/002_email_konfirmasi_pelanggan.sql` pada database yang sesuai. Notifikasi tutor
  dan admin tetap dikirim seperti sebelumnya. Untuk pendaftaran yang sudah lunas sebelum
  migrasi, jalankan `SELECT public.antrikan_email_pelanggan(<no_pendaftaran>);` satu kali.
- Untuk mengubah email tutor dan admin menjadi format detail kelas yang serupa dengan email
  pelanggan, jalankan `migrations/003_email_tutor_admin_serupa.sql`. Setiap admin menerima
  email ringkasan tersendiri (bukan lagi di-Cc pada email tutor).
- Untuk merapikan format email kelas dan menghindari emoji/karakter dekoratif yang tampil sebagai
  `??`, jalankan `migrations/007_format_email_teks.sql` pada database yang sesuai.
- Untuk memilih satu sub-materi per sesi dan membatasi unduhan modul sesuai pilihan, jalankan
  `migrations/005_pendaftaran_modul.sql` pada database yang sesuai.
- Untuk menyimpan lebih dari satu sub-materi pada sesi yang sama (misalnya paket reguler 2 sesi
  dengan 4 materi), jalankan `migrations/006_multi_materi_per_sesi.sql` setelah migrasi 005.
- Untuk menambahkan pilihan kelas online/offline pada pendaftaran dan membuat data kelas yang
  sesuai setelah pembayaran disetujui, jalankan `migrations/008_pilihan_jenis_kelas.sql`.
  Jenis kelas dipilih setelah jadwal dan sebelum ringkasan; lanjut dari pilihan itu menyimpan
  pendaftaran dan menahan jadwal. Record kelas online/offline baru dibuat setelah pembayaran
  disetujui. Pilihan untuk pendaftaran lama tetap NULL.
  Admin mengisi tautan Zoom melalui Payment review; pelanggan dan tutor dapat melihat tautan
  setelah disimpan.
- Untuk menambahkan pilihan lokasi offline saat pendaftaran, jalankan
  `migrations/009_pilihan_lokasi_offline.sql` setelah migrasi 008. Pelanggan memilih lokasi
  tentatif dari Golden Corner, Departemen Matematika, Plaza Fisika, atau Departemen Fisika
  sebelum ringkasan. Lokasi tersebut menjadi pilihan awal kelas dan admin dapat mengubahnya
  sesuai kondisi melalui Payment review.
- Untuk menyertakan informasi jenis kelas pada email konfirmasi pelanggan, jalankan
  `migrations/010_email_jenis_kelas.sql` setelah migrasi 009. Email kelas online mengarahkan
  pelanggan untuk mengecek tautan Zoom di web LOGIX secara berkala. Email kelas offline
  menyebutkan lokasi pilihan pelanggan sebagai lokasi tentatif yang dapat disesuaikan admin.
  Email yang sudah berada di antrean atau terkirim tidak diubah oleh migrasi ini.
- Untuk memilih tutor, paket sesi, materi, dan jadwal secara terpisah pada setiap mata kuliah,
  jalankan `migrations/011_tutor_paket_per_matkul.sql` setelah migrasi sebelumnya. Pelanggan tetap
  memilih tipe paket peserta satu kali; biaya tiap mata kuliah dijumlahkan sebelum diskon referral.
  Jalankan pada database uji dan periksa kompatibilitas data sebelum menerapkannya ke database utama.
- Untuk memilih format online/offline dan lokasi tentatif secara terpisah pada setiap mata kuliah,
  serta mengelola tautan Zoom/lokasi admin per mata kuliah, jalankan
  `migrations/012_format_kelas_per_matkul.sql` setelah migrasi 011. Pendaftaran lama tanpa detail
  per mata kuliah tetap memakai data kelas yang sudah ada.
- Untuk memoderasi ulasan pelanggan dan menampilkan hanya testimoni yang disetujui, jalankan
  `migrations/013_moderasi_ulasan.sql` pada database yang sesuai.
- Untuk menambahkan testimoni dari sumber eksternal dengan nama publik dan mengedit nama/isi/rating,
  jalankan `migrations/014_nama_ulasan_admin.sql` setelah migrasi 013.
- Untuk memblokir rentang waktu tutor secara bebas, membuat blok seharian yang menutup tanggal
  pada kalender pelanggan, dan mencegah pemesanan yang bertumpang tindih, jalankan
  `migrations/017_rentang_libur_tutor.sql` setelah migrasi 016. Blok lama akan dipindahkan otomatis.
- Untuk menolak pemesanan pada hari yang sama dan hanya mengizinkan jadwal mulai besok, jalankan
  `migrations/018_booking_mulai_besok.sql` setelah migrasi 017. Batas ini berdasarkan tanggal,
  bukan jam pemesanan.
- Untuk mendukung manajemen kode referral oleh admin (`aktif`, `maks_pemakaian`, `berlaku_sampai`,
  `catatan`) beserta diskon per peserta (tabel `pendaftaran_referral`, maksimal 1 kode per peserta,
  dapat dimasukkan oleh penanggung jawab saat booking atau diklaim peserta melalui
  `POST /pendaftaran/{no}/referral` sebelum bukti bayar dikirim), jalankan
  `migrations/021_kode_referral_admin.sql` pada database yang sesuai.

## Keamanan
- Pelanggan hanya boleh melihat dan mengubah pendaftarannya sendiri (cek `pendaftaran.nim`).
- Peran dibaca dari database saat membuat token, jangan dipercaya dari input pengguna.
- Unduh modul: jangan beri alamat file langsung; cek `modul_pelanggan` dan pilihan sub-materi
  pendaftaran lunas dulu. Pendaftaran lama tanpa pilihan sub-materi tetap memakai akses lama.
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
