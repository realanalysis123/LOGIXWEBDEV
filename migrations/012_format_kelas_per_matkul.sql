ALTER TABLE public.pendaftaran_matkul_paket
    ADD COLUMN jenis_kelas VARCHAR(10)
        CHECK (jenis_kelas IN ('online', 'offline') OR jenis_kelas IS NULL),
    ADD COLUMN lokasi_offline VARCHAR(100),
    ADD COLUMN ruangan VARCHAR(100),
    ADD COLUMN link_meeting TEXT,
    ADD CONSTRAINT pendaftaran_matkul_paket_lokasi_check
        CHECK (
            lokasi_offline IS NULL
            OR (
                jenis_kelas = 'offline'
                AND lokasi_offline IN (
                    'Golden Corner',
                    'Departemen Matematika',
                    'Plaza Fisika',
                    'Departemen Fisika'
                )
            )
        ),
    ADD CONSTRAINT pendaftaran_matkul_paket_ruangan_check
        CHECK (
            ruangan IS NULL
            OR (
                jenis_kelas = 'offline'
                AND ruangan IN (
                    'Golden Corner',
                    'Departemen Matematika',
                    'Plaza Fisika',
                    'Departemen Fisika'
                )
            )
        );

ALTER FUNCTION public.antrikan_email_pelanggan(INTEGER)
        RENAME TO antrikan_email_pelanggan_legacy;

CREATE OR REPLACE FUNCTION public.antrikan_email_pelanggan(p_no INTEGER)
RETURNS VOID
LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
  v_info_kelas TEXT;
  v_jadwal TEXT;
  v_subjek TEXT;
  v_isi TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.pendaftaran_matkul_paket
    WHERE no_pendaftaran = p_no
  ) THEN
    PERFORM public.antrikan_email_pelanggan_legacy(p_no);
    RETURN;
  END IF;

  SELECT p.no_pendaftaran, p.harga_final, pj.nama AS nama_pj,
         pj.email AS email_pj, tp.nama_tipe,
         (SELECT COUNT(*) FROM public.peserta_pendaftaran pp
          WHERE pp.no_pendaftaran = p.no_pendaftaran) AS jumlah_peserta,
         (SELECT string_agg(a.nama || ' (' || a.nim || ')', E'\n  - ' ORDER BY a.nama)
          FROM public.peserta_pendaftaran pp
          JOIN public.anggota a ON a.nim = pp.nim
          WHERE pp.no_pendaftaran = p.no_pendaftaran) AS daftar_peserta,
         (SELECT string_agg(
                   mk.nama_mk || ': ' ||
                   CASE pmp.jenis_kelas
                     WHEN 'online' THEN 'Online; tautan Zoom akan tersedia di web LOGIX.'
                     WHEN 'offline' THEN 'Offline; lokasi pilihan ' ||
                       COALESCE(pmp.lokasi_offline, 'belum dipilih') ||
                       ' bersifat tentatif dan dapat disesuaikan admin.'
                     ELSE 'Format kelas belum ditentukan.'
                   END,
                   E'\n' ORDER BY mk.nama_mk
                 )
          FROM public.pendaftaran_matkul_paket pmp
          JOIN public.mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
          WHERE pmp.no_pendaftaran = p.no_pendaftaran) AS informasi_kelas,
         (SELECT string_agg(
                   COALESCE(mk.nama_mk || ': ', '') ||
                   to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                   to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                   to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                   E'\n' ORDER BY k.tanggal, k.waktu_mulai
                 )
          FROM public.ketersediaan_tutor k
          LEFT JOIN public.mata_kuliah mk ON mk.kode_mk = k.kode_mk
          WHERE k.no_pendaftaran = p.no_pendaftaran
            AND k.status = 'terpakai') AS jadwal
  INTO r
  FROM public.pendaftaran p
  JOIN public.anggota pj ON pj.nim = p.nim
  JOIN public.tipe_paket tp ON tp.tipe_paket_id = p.tipe_paket_id
  WHERE p.no_pendaftaran = p_no
    AND p.status IN ('lunas', 'selesai');

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_subjek := '[LOGIX] Pendaftaran kelas #' || r.no_pendaftaran || ' berhasil';
  IF EXISTS (
    SELECT 1 FROM public.notifikasi_email
    WHERE no_pendaftaran = p_no
      AND kepada = r.email_pj
      AND subjek = v_subjek
  ) THEN
    RETURN;
  END IF;

  v_isi := 'LOGIX EDUCATION' || E'\n' ||
           'KONFIRMASI PENDAFTARAN KELAS' || E'\n\n' ||
           'Halo, ' || r.nama_pj || '.' || E'\n\n' ||
           'Pendaftaran kelas Anda berhasil. Berikut detailnya:' || E'\n\n' ||
           'Paket peserta     : ' || r.nama_tipe || E'\n' ||
           'Jumlah peserta    : ' || r.jumlah_peserta || E'\n' ||
           'Peserta:' || E'\n  - ' || COALESCE(r.daftar_peserta, '-') || E'\n\n' ||
           'FORMAT KELAS PER MATA KULIAH' || E'\n' ||
           COALESCE(r.informasi_kelas, '-') || E'\n\n' ||
           'JADWAL' || E'\n' || COALESCE(r.jadwal, 'Jadwal belum tersedia.') || E'\n\n' ||
           'Total            : Rp ' ||
             replace(to_char(r.harga_final, 'FM999,999,990'), ',', '.') || E'\n' ||
           'Status           : LUNAS' || E'\n\n' ||
           'Silakan cek detail kelas di web LOGIX untuk melihat tautan Zoom atau pembaruan lokasi.' ||
           E'\n\nLOGIX Education';

  INSERT INTO public.notifikasi_email (no_pendaftaran, kepada, subjek, isi)
  VALUES (p_no, r.email_pj, v_subjek, v_isi);
END;
$function$;
