ALTER TABLE public.ulasan
    ADD COLUMN IF NOT EXISTS status_review VARCHAR(20) NOT NULL DEFAULT 'menunggu',
    ADD COLUMN IF NOT EXISTS diperiksa_oleh VARCHAR REFERENCES public.anggota(nim) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS diperiksa_pada TIMESTAMP WITHOUT TIME ZONE,
    ADD COLUMN IF NOT EXISTS catatan_admin TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'ulasan_status_review_check'
          AND conrelid = 'public.ulasan'::regclass
    ) THEN
        ALTER TABLE public.ulasan
            ADD CONSTRAINT ulasan_status_review_check
            CHECK (status_review IN ('menunggu', 'diterima', 'ditolak'));
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS ulasan_status_tanggal_idx
    ON public.ulasan (status_review, tanggal_ulasan DESC);
