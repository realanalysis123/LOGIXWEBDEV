CREATE OR REPLACE FUNCTION public.antrikan_email_pelanggan(p_no integer)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
  v_isi TEXT;
  v_subjek TEXT;
  v_info_jenis TEXT;
BEGIN
  SELECT p.no_pendaftaran, p.harga_final, p.jenis_kelas, p.lokasi_offline,
         pj.nama AS nama_pj, pj.email AS email_pj,
         tp.nama_tipe, ps.jumlah_sesi, ps.mode,
         (SELECT COUNT(*) FROM peserta_pendaftaran x
          WHERE x.no_pendaftaran = p.no_pendaftaran) AS jml_peserta,
         (SELECT string_agg(a.nama || ' (' || a.nim || ')', E'\n  - ' ORDER BY a.nama)
          FROM peserta_pendaftaran x
          JOIN anggota a ON a.nim = x.nim
          WHERE x.no_pendaftaran = p.no_pendaftaran) AS daftar_peserta,
         (SELECT string_agg(mk.nama_mk, ', ' ORDER BY mk.nama_mk)
          FROM pendaftaran_matkul pm
          JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk
          WHERE pm.no_pendaftaran = p.no_pendaftaran) AS materi,
         (SELECT string_agg(
                   'Sesi ' || s.urutan || E'\nTanggal: ' || s.tanggal ||
                   E'\nWaktu: ' || s.jam || ' WIB',
                   E'\n\n' ORDER BY s.urutan)
          FROM (
            SELECT row_number() OVER (ORDER BY k.tanggal, k.waktu_mulai) AS urutan,
                   to_char(k.tanggal, 'DD-MM-YYYY') AS tanggal,
                   to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                     to_char(k.waktu_selesai, 'HH24:MI') AS jam
            FROM ketersediaan_tutor k
            WHERE k.no_pendaftaran = p.no_pendaftaran AND k.status = 'terpakai'
          ) s) AS jadwal_pelanggan
  INTO r
  FROM pendaftaran p
  JOIN anggota pj ON pj.nim = p.nim
  JOIN tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
  JOIN paket_sesi ps ON ps.paket_sesi_id = p.paket_sesi_id
  WHERE p.no_pendaftaran = p_no AND p.status IN ('lunas', 'selesai');

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_subjek := '[LOGIX] Pendaftaran kelas #' || r.no_pendaftaran || ' berhasil';

  IF EXISTS (
    SELECT 1 FROM notifikasi_email
    WHERE no_pendaftaran = p_no AND kepada = r.email_pj AND subjek = v_subjek
  ) THEN
    RETURN;
  END IF;

  v_info_jenis := CASE r.jenis_kelas
    WHEN 'online' THEN
      'Jenis kelas      : Online' || E'\n' ||
      'Tautan Zoom akan ditambahkan oleh admin. Silakan cek detail kelas di web LOGIX secara berkala untuk melihat tautan.'
    WHEN 'offline' THEN
      'Jenis kelas      : Offline' || E'\n' ||
      'Lokasi pilihan   : ' || COALESCE(r.lokasi_offline, 'Belum dipilih') || E'\n' ||
      'Lokasi ini bersifat tentatif dan untuk sementara mengikuti pilihan Anda. Admin dapat menyesuaikannya sesuai kondisi. Silakan cek detail kelas di web LOGIX secara berkala untuk melihat pembaruan lokasi.'
    ELSE
      'Jenis kelas      : Belum ditentukan'
  END;

  v_isi := 'LOGIX EDUCATION' || E'\n' ||
           'KONFIRMASI PENDAFTARAN KELAS' || E'\n\n' ||
           'Halo, ' || r.nama_pj || '.' || E'\n\n' ||
           'Pendaftaran kelas Anda berhasil. Berikut detailnya:' || E'\n\n' ||
           'DETAIL KELAS' || E'\n' ||
           'Paket            : ' || r.nama_tipe || E'\n' ||
           'Jumlah peserta   : ' || r.jml_peserta || E'\n' ||
           'Peserta:' || E'\n  - ' || COALESCE(r.daftar_peserta, '-') || E'\n' ||
           'Materi           : ' || COALESCE(r.materi, '-') || E'\n' ||
           'Mode             : ' || r.mode || E'\n' ||
           v_info_jenis || E'\n\n' ||
           'JADWAL KELAS' || E'\n' ||
           COALESCE(r.jadwal_pelanggan, 'Jadwal belum tersedia.') || E'\n\n' ||
           'PEMBAYARAN' || E'\n' ||
           'Total            : Rp ' ||
             replace(to_char(r.harga_final, 'FM999,999,990'), ',', '.') || E'\n' ||
           'Status           : LUNAS' || E'\n\n' ||
           'Terima kasih telah menjadi bagian dari LOGIX Education.' || E'\n\n' ||
           'LOGIX Education' || E'\n' ||
           'Instagram: @logix_edu' || E'\n' ||
           'Contact person: +62 817-7232-9978 (Nayya)';

  INSERT INTO notifikasi_email (no_pendaftaran, kepada, subjek, isi)
  VALUES (p_no, r.email_pj, v_subjek, v_isi);
END;
$function$;
