CREATE TABLE IF NOT EXISTS public.tutor_libur_rentang (
    tutor_nim text NOT NULL,
    tanggal date NOT NULL,
    waktu_mulai time without time zone NOT NULL,
    waktu_selesai time without time zone NOT NULL,
    CONSTRAINT tutor_libur_rentang_pk
        PRIMARY KEY (tutor_nim, tanggal, waktu_mulai, waktu_selesai),
    CONSTRAINT tutor_libur_rentang_waktu_valid
        CHECK (waktu_selesai > waktu_mulai)
);

CREATE INDEX IF NOT EXISTS tutor_libur_rentang_tanggal_idx
    ON public.tutor_libur_rentang (tutor_nim, tanggal);

WITH rentang_terurut AS (
    SELECT tutor_nim, tanggal, waktu_mulai, waktu_selesai,
           max(waktu_selesai) OVER (
               PARTITION BY tutor_nim, tanggal
               ORDER BY waktu_mulai, waktu_selesai
               ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
           ) AS akhir_sebelumnya
    FROM public.ketersediaan_tutor
    WHERE status = 'libur' AND waktu_selesai > waktu_mulai
), kelompok_rentang AS (
    SELECT tutor_nim, tanggal, waktu_mulai, waktu_selesai,
           sum(
               CASE WHEN akhir_sebelumnya IS NULL OR waktu_mulai > akhir_sebelumnya
                    THEN 1 ELSE 0 END
           ) OVER (
               PARTITION BY tutor_nim, tanggal
               ORDER BY waktu_mulai, waktu_selesai
               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
           ) AS kelompok
    FROM rentang_terurut
)
INSERT INTO public.tutor_libur_rentang (tutor_nim, tanggal, waktu_mulai, waktu_selesai)
SELECT tutor_nim, tanggal, min(waktu_mulai), max(waktu_selesai)
FROM kelompok_rentang
GROUP BY tutor_nim, tanggal, kelompok
ON CONFLICT DO NOTHING;

DELETE FROM public.ketersediaan_tutor
WHERE status = 'libur';

CREATE OR REPLACE FUNCTION public.tolak_jadwal_tutor_di_waktu_libur()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.status IN ('ditahan', 'terpakai') THEN
        PERFORM pg_advisory_xact_lock(
            hashtext(NEW.tutor_nim),
            NEW.tanggal - DATE '2000-01-01'
        );

        IF EXISTS (
            SELECT 1
            FROM public.tutor_libur_rentang l
            WHERE l.tutor_nim = NEW.tutor_nim
              AND l.tanggal = NEW.tanggal
              AND l.waktu_mulai < NEW.waktu_selesai
              AND l.waktu_selesai > NEW.waktu_mulai
        ) THEN
            RAISE EXCEPTION 'Jadwal % pukul % berbenturan dengan waktu libur tutor',
                NEW.tanggal, NEW.waktu_mulai;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tutor_libur_rentang_cegah_pemesanan_insert
    ON public.ketersediaan_tutor;
DROP TRIGGER IF EXISTS tutor_libur_rentang_cegah_pemesanan_update
    ON public.ketersediaan_tutor;

CREATE TRIGGER tutor_libur_rentang_cegah_pemesanan_insert
BEFORE INSERT ON public.ketersediaan_tutor
FOR EACH ROW
EXECUTE FUNCTION public.tolak_jadwal_tutor_di_waktu_libur();

CREATE TRIGGER tutor_libur_rentang_cegah_pemesanan_update
BEFORE UPDATE OF tutor_nim, tanggal, waktu_mulai, waktu_selesai
ON public.ketersediaan_tutor
FOR EACH ROW
EXECUTE FUNCTION public.tolak_jadwal_tutor_di_waktu_libur();
