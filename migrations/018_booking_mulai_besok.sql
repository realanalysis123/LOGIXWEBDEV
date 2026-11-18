DO $migration$
DECLARE
    v_definisi TEXT;
BEGIN
    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran(integer,date[],time[],interval)'::regprocedure
    );
    IF position('p_tanggal[i] < CURRENT_DATE' IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'ajukan_pendaftaran does not contain the expected booking date check';
    END IF;
    v_definisi := replace(
        v_definisi,
        'p_tanggal[i] < CURRENT_DATE',
        'p_tanggal[i] <= CURRENT_DATE'
    );
    EXECUTE v_definisi;

    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran_per_matkul(integer,jsonb,interval)'::regprocedure
    );
    IF position('r_sesi.tanggal < CURRENT_DATE' IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'ajukan_pendaftaran_per_matkul does not contain the expected booking date check';
    END IF;
    v_definisi := replace(
        v_definisi,
        'r_sesi.tanggal < CURRENT_DATE',
        'r_sesi.tanggal <= CURRENT_DATE'
    );
    EXECUTE v_definisi;
END;
$migration$;
