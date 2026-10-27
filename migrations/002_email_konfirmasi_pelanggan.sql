CREATE OR REPLACE FUNCTION public.antrikan_email_pelanggan(p_no integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE r RECORD; v_isi TEXT; v_subjek TEXT;
BEGIN
  SELECT p.no_pendaftaran, p.harga_final, pj.nama AS nama_pj, pj.email AS email_pj,
         tp.nama_tipe, ps.jumlah_sesi, ps.mode,
         (SELECT COUNT(*) FROM peserta_pendaftaran x WHERE x.no_pendaftaran = p.no_pendaftaran) AS jml_peserta,
         (SELECT string_agg(a.nama || ' (' || a.nim || ')', E'\n  - ' ORDER BY a.nama)
            FROM peserta_pendaftaran x JOIN anggota a ON a.nim = x.nim
            WHERE x.no_pendaftaran = p.no_pendaftaran) AS daftar_peserta,
         (SELECT string_agg(mk.nama_mk, ', ' ORDER BY mk.nama_mk)
            FROM pendaftaran_matkul pm JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk
            WHERE pm.no_pendaftaran = p.no_pendaftaran) AS materi,
         (SELECT string_agg(
                   '📍 Sesi ' || s.urutan || E'\n' || s.tanggal || ' | ' || s.jam || ' WIB',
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
  JOIN anggota pj     ON pj.nim = p.nim
  JOIN tipe_paket tp  ON tp.tipe_paket_id = p.tipe_paket_id
  JOIN paket_sesi ps  ON ps.paket_sesi_id = p.paket_sesi_id
  WHERE p.no_pendaftaran = p_no AND p.status IN ('lunas', 'selesai');

  IF NOT FOUND THEN RETURN; END IF;

  v_subjek := '[LOGIX] Pendaftaran kelas #' || r.no_pendaftaran || ' berhasil';

  IF EXISTS (
    SELECT 1 FROM notifikasi_email
    WHERE no_pendaftaran = p_no AND kepada = r.email_pj AND subjek = v_subjek
  ) THEN
    RETURN;
  END IF;

  v_isi := 'Halo, ' || r.nama_pj || '! 👋🏻' || E'\n\n' ||
           'Pendaftaran kelasmu di LOGIX Education berhasil! 🎉 Berikut detail kelasmu:' ||
           E'\n\n📚 DETAIL KELAS\n\n' ||
           '* Paket: ' || r.nama_tipe || E'\n' ||
           '* Jumlah Peserta: ' || r.jml_peserta || E'\n' ||
           '* Peserta:' || E'\n  - ' || COALESCE(r.daftar_peserta, '-') || E'\n' ||
           '* Materi: ' || COALESCE(r.materi, '-') || E'\n' ||
           '* Mode: ' || r.mode || E'\n\n' ||
           '🗓️ JADWAL KELAS' || E'\n\n' ||
           COALESCE(r.jadwal_pelanggan, 'Jadwal belum tersedia.') || E'\n\n' ||
           '💳 PEMBAYARAN' || E'\n\n' ||
           '* Total: Rp ' || replace(to_char(r.harga_final, 'FM999,999,990'), ',', '.') || E'\n' ||
           '* Status: ✅ Lunas' || E'\n\n' ||
           '━━━━━━━━━━━━━━━━━━' || E'\n\n' ||
           'Ready to learn and grow?' || E'\n' ||
           'See you in class! 🚀' || E'\n\n' ||
           'LOGIX Education 📚' || E'\n' ||
           '> 𝙈𝙖𝙠𝙞𝙣𝙜 𝘾𝙤𝙢𝙥𝙡𝙚𝙭 𝙏𝙤𝙥𝙞𝙘𝙨 𝙎𝙞𝙢𝙥𝙡𝙚 𝙬𝙞𝙩𝙝 𝙇𝙊𝙂𝙄𝙓' || E'\n\n' ||
           'Instagram: @logix_edu' || E'\n' ||
           'Contact person: +62 817-7232-9978 (Nayya)';

  INSERT INTO notifikasi_email (no_pendaftaran, kepada, subjek, isi)
  VALUES (p_no, r.email_pj, v_subjek, v_isi);
END; $function$;

CREATE OR REPLACE FUNCTION public.antrikan_email_tutor(p_no integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE r RECORD; v_cc TEXT; v_isi TEXT;
BEGIN
  SELECT p.no_pendaftaran, p.harga_final, tt.email AS email_tutor, tt.nama AS nama_tutor,
         pj.nama AS nama_pj, pj.email AS email_pj,
         tp.nama_tipe, ps.jumlah_sesi, ps.mode,
         (SELECT COUNT(*) FROM peserta_pendaftaran x WHERE x.no_pendaftaran = p.no_pendaftaran) AS jml_peserta,
         (SELECT string_agg(a.nama || ' (' || a.nim || ')', E'\n  - ' ORDER BY a.nama)
            FROM peserta_pendaftaran x JOIN anggota a ON a.nim = x.nim
            WHERE x.no_pendaftaran = p.no_pendaftaran) AS daftar_peserta,
         (SELECT string_agg(mk.nama_mk, ', ' ORDER BY mk.nama_mk)
            FROM pendaftaran_matkul pm JOIN mata_kuliah mk ON mk.kode_mk = pm.kode_mk
            WHERE pm.no_pendaftaran = p.no_pendaftaran) AS materi,
         (SELECT string_agg(to_char(k.tanggal,'DD-MM-YYYY') || ' pukul ' ||
                            to_char(k.waktu_mulai,'HH24:MI') || '-' || to_char(k.waktu_selesai,'HH24:MI'),
                            E'\n  - ' ORDER BY k.tanggal, k.waktu_mulai)
            FROM ketersediaan_tutor k
            WHERE k.no_pendaftaran = p.no_pendaftaran AND k.status = 'terpakai') AS jadwal,
         (SELECT string_agg(to_char(k.tanggal,'DD-MM-YYYY') || ' pukul ' ||
                            to_char(k.waktu_mulai,'HH24:MI') || '-' || to_char(k.waktu_selesai,'HH24:MI'),
                            E'\n  - ' ORDER BY k.tanggal, k.waktu_mulai)
            FROM ketersediaan_tutor k
            WHERE k.no_pendaftaran = p.no_pendaftaran AND k.status = 'terpakai') AS jadwal
  INTO r
  FROM pendaftaran p
  JOIN anggota tt     ON tt.nim = p.tutor_nim
  JOIN anggota pj     ON pj.nim = p.nim
  JOIN tipe_paket tp  ON tp.tipe_paket_id = p.tipe_paket_id
  JOIN paket_sesi ps  ON ps.paket_sesi_id = p.paket_sesi_id
  WHERE p.no_pendaftaran = p_no;

  IF NOT FOUND THEN RETURN; END IF;

  SELECT string_agg(email, ', ') INTO v_cc
  FROM anggota
  WHERE is_admin AND email <> r.email_tutor;

  v_isi := 'Halo ' || r.nama_tutor || E',\n\n' ||
           'Ada pendaftaran baru yang memilih Anda (No. ' || r.no_pendaftaran || E').\n\n' ||
           'Penanggung jawab : ' || r.nama_pj || ' (' || r.email_pj || E')\n' ||
           'Paket            : ' || r.nama_tipe || ', ' || r.jumlah_sesi || ' sesi, mode ' || r.mode || E'\n' ||
           'Jumlah peserta   : ' || r.jml_peserta || E' orang\n' ||
           E'Peserta:\n  - ' || r.daftar_peserta || E'\n' ||
           'Materi           : ' || r.materi || E'\n' ||
           E'Jadwal:\n  - ' || COALESCE(r.jadwal, '-') || E'\n' ||
           'Total pembayaran : Rp ' || replace(to_char(r.harga_final, 'FM999,999,990'), ',', '.') ||
           E' (sudah lunas)\n\nSalam,\nAdmin LOGIX';

  INSERT INTO notifikasi_email (no_pendaftaran, kepada, cc, subjek, isi)
  VALUES (p_no, r.email_tutor, v_cc,
          '[LOGIX] Pendaftaran baru #' || r.no_pendaftaran || ' - ' || r.jml_peserta || ' peserta',
          v_isi);

  PERFORM public.antrikan_email_pelanggan(p_no);
END; $function$;
