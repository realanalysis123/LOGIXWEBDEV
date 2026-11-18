BEGIN;

-- 1. Pindahkan sisa data pendaftaran lama (jika ada) ke skema per mata kuliah
INSERT INTO public.pendaftaran_matkul_paket (
    no_pendaftaran, kode_mk, tutor_nim, paket_sesi_id,
    jenis_kelas, lokasi_offline
)
SELECT pm.no_pendaftaran,
       pm.kode_mk,
       p.tutor_nim,
       p.paket_sesi_id,
       p.jenis_kelas,
       p.lokasi_offline
FROM public.pendaftaran_matkul pm
JOIN public.pendaftaran p ON p.no_pendaftaran = pm.no_pendaftaran
WHERE p.tutor_nim IS NOT NULL
  AND p.paket_sesi_id IS NOT NULL
ON CONFLICT (no_pendaftaran, kode_mk) DO NOTHING;

INSERT INTO public.pendaftaran_modul_per_matkul (
    no_pendaftaran, kode_mk, sesi_ke, modul_id
)
SELECT pm.no_pendaftaran,
       m.kode_mk,
       pm.sesi_ke,
       pm.modul_id
FROM public.pendaftaran_modul pm
JOIN public.modul m ON m.modul_id = pm.modul_id
JOIN public.pendaftaran_matkul_paket pmp
  ON pmp.no_pendaftaran = pm.no_pendaftaran
 AND pmp.kode_mk = m.kode_mk
ON CONFLICT DO NOTHING;

-- 2. Perbarui ajukan_pendaftaran_per_matkul agar tidak lagi membaca pendaftaran_matkul
DO $migration$
DECLARE
    v_definisi TEXT;
    v_blok_hitung TEXT := $blok$
  SELECT COUNT(*) INTO v_jumlah_matkul
  FROM public.pendaftaran_matkul
  WHERE no_pendaftaran = p_no;

  SELECT COUNT(*) INTO v_jumlah_paket
  FROM public.pendaftaran_matkul_paket
  WHERE no_pendaftaran = p_no;

  IF v_jumlah_matkul = 0 OR v_jumlah_matkul <> v_jumlah_paket THEN
    RAISE EXCEPTION 'Setiap mata kuliah harus memiliki tutor dan paket sesi';
  END IF;$blok$;
    v_blok_hitung_baru TEXT := $blok$
  SELECT COUNT(*) INTO v_jumlah_paket
  FROM public.pendaftaran_matkul_paket
  WHERE no_pendaftaran = p_no;

  IF v_jumlah_paket = 0 THEN
    RAISE EXCEPTION 'Setiap mata kuliah harus memiliki tutor dan paket sesi';
  END IF;$blok$;
    v_blok_cek_pm TEXT := $blok$
  IF EXISTS (
    SELECT 1
    FROM public.pendaftaran_matkul_paket pmp
    LEFT JOIN public.pendaftaran_matkul pm
      ON pm.no_pendaftaran = pmp.no_pendaftaran
     AND pm.kode_mk = pmp.kode_mk
    WHERE pmp.no_pendaftaran = p_no
      AND pm.kode_mk IS NULL
  ) THEN
    RAISE EXCEPTION 'Paket sesi dipilih untuk mata kuliah yang tidak terdaftar';
  END IF;$blok$;
BEGIN
    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran_per_matkul(integer,jsonb,interval)'::regprocedure
    );

    IF position(v_blok_hitung IN v_definisi) > 0 THEN
        v_definisi := replace(v_definisi, v_blok_hitung, v_blok_hitung_baru);
    END IF;

    IF position(v_blok_cek_pm IN v_definisi) > 0 THEN
        v_definisi := replace(v_definisi, v_blok_cek_pm, '');
    END IF;

    EXECUTE v_definisi;
END;
$migration$;

-- 3. Hapus fungsi & trigger legacy yang bergantung pada tabel lama
DROP FUNCTION IF EXISTS public.cek_maks_materi() CASCADE;
DROP FUNCTION IF EXISTS public.pilih_materi(integer, character varying[]);
DROP FUNCTION IF EXISTS public.ajukan_pendaftaran(integer, date[], time without time zone[], interval);
DROP FUNCTION IF EXISTS public.antrikan_email_pelanggan_legacy(integer);
DROP FUNCTION IF EXISTS public.antrikan_email_tutor_legacy(integer);

-- 4. Hapus tabel duplikat lama
DROP TABLE IF EXISTS public.pendaftaran_modul;
DROP TABLE IF EXISTS public.pendaftaran_matkul;

COMMIT;
