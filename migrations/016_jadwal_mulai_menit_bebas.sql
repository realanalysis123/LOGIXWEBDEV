DO $migration$
DECLARE
    v_definisi TEXT;
BEGIN
    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran(integer,date[],time[],interval)'::regprocedure
    );
    IF position('EXTRACT(MINUTE FROM p_mulai[i]) NOT IN (0, 30)' IN v_definisi) = 0
       OR position('generate_series(0, 3) AS jam(urutan)' IN v_definisi) = 0
       OR position('jam.urutan * interval ''30 minutes''' IN v_definisi) = 0
       OR position('(jam.urutan + 1) * interval ''30 minutes''' IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'ajukan_pendaftaran must be updated by migration 015 before migration 016';
    END IF;
    v_definisi := replace(
        v_definisi,
        'EXTRACT(MINUTE FROM p_mulai[i]) NOT IN (0, 30)',
        'FALSE'
    );
    v_definisi := replace(v_definisi, 'generate_series(0, 3) AS jam(urutan)',
                          'generate_series(0, 119) AS jam(urutan)');
    v_definisi := replace(v_definisi, 'jam.urutan * interval ''30 minutes''',
                          'jam.urutan * interval ''1 minute''');
    v_definisi := replace(v_definisi, '(jam.urutan + 1) * interval ''30 minutes''',
                          '(jam.urutan + 1) * interval ''1 minute''');
    v_definisi := replace(v_definisi, 'interval 30 menit', 'interval 1 menit');
    IF position('generate_series(0, 3)' IN v_definisi) > 0
       OR position('interval ''30 minutes''' IN v_definisi) > 0 THEN
        RAISE EXCEPTION 'Failed to update minute-level availability in ajukan_pendaftaran';
    END IF;
    EXECUTE v_definisi;

    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran_per_matkul(integer,jsonb,interval)'::regprocedure
    );
    IF position('EXTRACT(MINUTE FROM r_sesi.jam_mulai) NOT IN (0, 30)' IN v_definisi) = 0
       OR position('generate_series(0, 3) AS jam(urutan)' IN v_definisi) = 0
       OR position('jam.urutan * INTERVAL ''30 minutes''' IN v_definisi) = 0
       OR position('(jam.urutan + 1) * INTERVAL ''30 minutes''' IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'ajukan_pendaftaran_per_matkul must be updated by migration 015 before migration 016';
    END IF;
    v_definisi := replace(
        v_definisi,
        'EXTRACT(MINUTE FROM r_sesi.jam_mulai) NOT IN (0, 30)',
        'FALSE'
    );
    v_definisi := replace(v_definisi, 'generate_series(0, 3) AS jam(urutan)',
                          'generate_series(0, 119) AS jam(urutan)');
    v_definisi := replace(v_definisi, 'jam.urutan * INTERVAL ''30 minutes''',
                          'jam.urutan * INTERVAL ''1 minute''');
    v_definisi := replace(v_definisi, '(jam.urutan + 1) * INTERVAL ''30 minutes''',
                          '(jam.urutan + 1) * INTERVAL ''1 minute''');
    v_definisi := replace(v_definisi, 'interval 30 menit', 'interval 1 menit');
    IF position('generate_series(0, 3)' IN v_definisi) > 0
       OR position('INTERVAL ''30 minutes''' IN v_definisi) > 0 THEN
        RAISE EXCEPTION 'Failed to update minute-level availability in ajukan_pendaftaran_per_matkul';
    END IF;
    EXECUTE v_definisi;
END;
$migration$;
