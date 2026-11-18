-- 021: Manajemen kode referral oleh admin + diskon per peserta (multi-kode per pendaftaran)
BEGIN;

ALTER TABLE public.kode_referral
    ADD COLUMN IF NOT EXISTS aktif BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS maks_pemakaian INTEGER DEFAULT 1,
    ADD COLUMN IF NOT EXISTS berlaku_sampai TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS catatan TEXT,
    ADD COLUMN IF NOT EXISTS dibuat_oleh VARCHAR(20) REFERENCES public.anggota(nim),
    ADD COLUMN IF NOT EXISTS dibuat TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.kode_referral
    ALTER COLUMN diskon_persen SET DEFAULT 10;

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'kode_referral_maks_pemakaian_check'
          AND conrelid = 'public.kode_referral'::regclass
    ) THEN
        ALTER TABLE public.kode_referral
            ADD CONSTRAINT kode_referral_maks_pemakaian_check
            CHECK (maks_pemakaian IS NULL OR maks_pemakaian >= 1);
    END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS idx_pendaftaran_kode_referral_upper
    ON public.pendaftaran (upper(kode_referral))
    WHERE kode_referral IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.pendaftaran_referral (
    no_pendaftaran INTEGER NOT NULL REFERENCES public.pendaftaran(no_pendaftaran) ON DELETE CASCADE,
    kode_referral VARCHAR(50) NOT NULL REFERENCES public.kode_referral(kode),
    nim_peserta VARCHAR(20) REFERENCES public.anggota(nim),
    diskon_persen NUMERIC(5,2) NOT NULL DEFAULT 10,
    ditambahkan TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (no_pendaftaran, kode_referral)
);

CREATE INDEX IF NOT EXISTS idx_pendaftaran_referral_kode_upper
    ON public.pendaftaran_referral (upper(kode_referral));

CREATE UNIQUE INDEX IF NOT EXISTS idx_pendaftaran_referral_nim_unik
    ON public.pendaftaran_referral (no_pendaftaran, nim_peserta)
    WHERE nim_peserta IS NOT NULL;

INSERT INTO public.pendaftaran_referral (no_pendaftaran, kode_referral, diskon_persen)
SELECT p.no_pendaftaran, kr.kode, kr.diskon_persen
FROM public.pendaftaran p
JOIN public.kode_referral kr ON upper(kr.kode) = upper(p.kode_referral)
WHERE p.kode_referral IS NOT NULL
ON CONFLICT (no_pendaftaran, kode_referral) DO NOTHING;

CREATE OR REPLACE FUNCTION public.validasi_kode_referral(
    p_kode TEXT,
    p_kecuali_no INTEGER DEFAULT NULL
)
RETURNS TABLE (
    kode VARCHAR,
    diskon_persen NUMERIC,
    maks_pemakaian INTEGER,
    jumlah_terpakai BIGINT,
    berlaku_sampai TIMESTAMPTZ
)
LANGUAGE plpgsql
AS $function$
DECLARE
    v_kode TEXT;
    r_kode RECORD;
    v_terpakai BIGINT;
BEGIN
    v_kode := upper(btrim(COALESCE(p_kode, '')));
    IF v_kode = '' THEN
        RAISE EXCEPTION 'Kode referral tidak boleh kosong';
    END IF;

    PERFORM public.lepas_kedaluwarsa();

    SELECT kr.*
    INTO r_kode
    FROM public.kode_referral kr
    WHERE upper(kr.kode) = v_kode
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kode referral tidak ditemukan';
    END IF;

    IF NOT COALESCE(r_kode.aktif, true) THEN
        RAISE EXCEPTION 'Kode referral sudah tidak aktif';
    END IF;

    IF r_kode.berlaku_sampai IS NOT NULL AND now() > r_kode.berlaku_sampai THEN
        RAISE EXCEPTION 'Kode referral sudah kedaluwarsa';
    END IF;

    SELECT COUNT(*)
    INTO v_terpakai
    FROM public.pendaftaran p
    WHERE (p_kecuali_no IS NULL OR p.no_pendaftaran <> p_kecuali_no)
      AND (
          p.status IN ('menunggu_pembayaran', 'lunas', 'selesai')
          OR (p.status = 'draft' AND p.tanggal_daftar >= now() - INTERVAL '15 minutes')
      )
      AND (
          upper(p.kode_referral) = upper(r_kode.kode)
          OR EXISTS (
              SELECT 1
              FROM public.pendaftaran_referral pr
              WHERE pr.no_pendaftaran = p.no_pendaftaran
                AND upper(pr.kode_referral) = upper(r_kode.kode)
          )
      );

    IF r_kode.maks_pemakaian IS NOT NULL AND v_terpakai >= r_kode.maks_pemakaian THEN
        RAISE EXCEPTION 'Kuota kode referral sudah habis terpakai';
    END IF;

    RETURN QUERY
    SELECT r_kode.kode::VARCHAR,
           r_kode.diskon_persen::NUMERIC,
           r_kode.maks_pemakaian,
           v_terpakai,
           r_kode.berlaku_sampai;
END;
$function$;

-- Perbarui ajukan_pendaftaran_per_matkul agar memvalidasi seluruh kode referral di
-- pendaftaran_referral dan menghitung potongan per peserta (1 kode = 1 porsi peserta).
DO $migration$
DECLARE
    v_definisi TEXT;
    v_blok_lama TEXT := $blok$
  IF r_pendaftaran.kode_referral IS NOT NULL THEN
    SELECT diskon_persen INTO v_diskon
    FROM public.kode_referral
    WHERE kode = r_pendaftaran.kode_referral;
  END IF;

  v_final := ROUND(v_awal * (1 - COALESCE(v_diskon, 0) / 100), 2);$blok$;
    v_blok_baru TEXT := $blok$
  IF r_pendaftaran.kode_referral IS NOT NULL THEN
    INSERT INTO public.pendaftaran_referral (no_pendaftaran, kode_referral, diskon_persen)
    SELECT p_no, kr.kode, kr.diskon_persen
    FROM public.kode_referral kr
    WHERE upper(kr.kode) = upper(r_pendaftaran.kode_referral)
    ON CONFLICT (no_pendaftaran, kode_referral) DO NOTHING;
  END IF;

  IF (
    SELECT COUNT(*)
    FROM public.pendaftaran_referral pr
    WHERE pr.no_pendaftaran = p_no
  ) > v_peserta THEN
    RAISE EXCEPTION 'Jumlah kode referral melebihi jumlah peserta dalam pendaftaran';
  END IF;

  SELECT COALESCE(SUM(v.diskon_persen), 0)
  INTO v_diskon
  FROM public.pendaftaran_referral pr
  CROSS JOIN LATERAL public.validasi_kode_referral(pr.kode_referral, p_no) v
  WHERE pr.no_pendaftaran = p_no;

  v_final := ROUND(
    v_awal * GREATEST(0, 1 - COALESCE(v_diskon, 0) / (100 * GREATEST(v_peserta, 1))),
    0
  );$blok$;
BEGIN
    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran_per_matkul(integer,jsonb,interval)'::regprocedure
    );

    IF position(v_blok_lama IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'Definisi ajukan_pendaftaran_per_matkul tidak sesuai untuk pembaruan referral';
    END IF;

    v_definisi := replace(v_definisi, v_blok_lama, v_blok_baru);
    EXECUTE v_definisi;
END;
$migration$;

COMMIT;
