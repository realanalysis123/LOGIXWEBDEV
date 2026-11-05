ALTER TABLE public.ulasan
    ALTER COLUMN nim DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS nama_tampilan VARCHAR(100);

COMMENT ON COLUMN public.ulasan.nama_tampilan IS
    'Nama publik ulasan; dapat diisi admin untuk testimoni dari sumber eksternal.';
