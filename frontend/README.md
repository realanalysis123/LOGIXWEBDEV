# LOGIX Frontend

Frontend LOGIX menggunakan React, TypeScript, dan Vite.

## Alur pelanggan

Setelah login, pelanggan dapat memilih mata kuliah dan tutor, memilih gaya
belajar Regular atau Paham, jumlah sesi, lalu sub-materi sesuai paket (Regular: 2, 4,
atau 7 materi untuk 1, 2, atau 3 sesi; Paham: satu materi per sesi).
Pelanggan kemudian memilih peserta dan waktu melalui kalender bulanan dengan jam
mulai per jam, meninjau pendaftaran, lalu mengunggah bukti transfer. Satu sesi
berlangsung dua jam. Riwayat pendaftaran menampilkan semua status, detail jadwal
dan pembayaran, serta memungkinkan penanggung jawab mengunggah ulang bukti yang
ditolak atau membatalkan pendaftaran yang belum lunas.

Alur pilihan sesi dan sub-materi membutuhkan migrasi 004–006. Pilihan tutor,
paket, materi, jadwal, dan format kelas per mata kuliah membutuhkan migrasi 011
dan 012. Fitur lupa/reset password menggunakan tabel dari
`migrations/001_kode_reset_password.sql`; kode reset dikirim lewat antrean email,
sehingga pengiriman SMTP harus sudah dikonfigurasi.

Halaman pembayaran menampilkan QRIS LOGIX Education dari `frontend/public/logix-qris.jpeg`.
Pelanggan memasukkan nominal tagihan secara tepat pada aplikasi pembayaran, lalu
mengunggah bukti pembayaran untuk diverifikasi admin. Payment gateway belum digunakan.

Setelah pembayaran dikonfirmasi admin, pelanggan dapat membuka **My modules**
untuk melihat dan mengunduh materi yang tersedia. Akun admin mendapat menu
**Payment review** untuk memeriksa antrean bukti, melihat gambar/PDF, menerima
pembayaran, atau menolaknya dengan alasan yang dikirimkan kepada pelanggan.

Akun tutor dapat membuka **Tutor desk** untuk melihat dan mengunduh seluruh
modul dari mata kuliah yang diajarkan serta ringkasan kelas lunas, termasuk
peserta, mata kuliah, jadwal, penanggung jawab, dan pembayaran seperti detail
email konfirmasi. Daftar kelas menampilkan semua kelas mendatang dan dapat
difilter berdasarkan tanggal. Tutor dan admin tidak mendapat alur booking.
Tutor dapat mengubah deskripsi, pencapaian, dan foto melalui menu **My profile**;
nama dan program studi mengikuti data akun. Admin dapat membuka **Tutor
profiles**, memilih tutor aktif atau memasukkan NIM untuk mengelola profil tutor.
Pelanggan dapat melihat detail profil dari tombol **Lihat profil** pada setiap
pilihan tutor. Fitur ini membutuhkan migrasi `migrations/019_profil_tutor.sql`
pada backend.
Admin memiliki **Manage calendar** untuk menutup tanggal agar tidak dapat dipilih
pelanggan lewat kalender bulanan, membuka kembali tanggal, dan tetap mengakses
**Payment review**. Tutor memiliki **My availability** untuk memilih tanggal di
kalender lalu mengisi rentang waktu yang tidak tersedia; hanya slot sesi dua jam
yang sepenuhnya berada dalam rentang tersebut yang diliburkan. Tutor juga dapat
meliburkan seluruh hari. Slot yang telah ditahan atau terpesan ditampilkan dan
tidak dapat diubah.

Absensi tersedia sebagai menu terpisah **My attendance** untuk pelanggan,
**Attendance** untuk tutor, dan **Attendance review** untuk admin. Tutor dapat mencatat serta mengubah
status hadir, izin, sakit, atau alpa untuk peserta pada jadwal yang ditugaskan
kepadanya, termasuk sesi lampau. Admin dapat melihat seluruh catatan dalam
rentang tanggal yang dipilih dan mengubah status peserta. Akun pemilik pendaftaran
dapat melihat absensi seluruh peserta dalam pendaftarannya, sedangkan akun peserta
tambahan hanya melihat absensi dirinya sendiri.

Pelanggan dapat mengirim rating dan testimoni umum melalui menu terpisah
**My reviews**. Admin memoderasi melalui **Review moderation**; testimoni yang disetujui tampil
beserta nama tampilan atau nama pemilik akun jika nama tampilan belum diatur pada panel
publik, sedangkan ulasan yang menunggu atau ditolak tidak ditampilkan. Admin juga dapat
menambahkan testimoni dari media sosial dengan
nama yang ditentukan dan mengedit nama, isi, atau rating melalui **Review moderation**.
Skema moderasi dan nama publik membutuhkan migrasi 013 dan 014.

## Menjalankan lokal

Tombol WhatsApp dan Instagram mengambang tersedia di bagian bawah halaman publik.

1. Pasang Node.js versi 18 atau lebih baru.
2. Dari folder `frontend`, pasang dependency dan jalankan Vite:

   ```powershell
   npm install
   npm run dev
   ```

3. Jalankan backend FastAPI di `http://127.0.0.1:8000`. Vite meneruskan
   permintaan `/api/*` ke backend dan menghapus prefix `/api`.

Salin `.env.example` menjadi `.env.local` bila ingin mengubah
`VITE_API_BASE_URL`. Jangan masukkan rahasia ke variabel `VITE_*`; nilainya
akan tersedia di browser.

## Build

```powershell
npm run build
npm run preview
```
