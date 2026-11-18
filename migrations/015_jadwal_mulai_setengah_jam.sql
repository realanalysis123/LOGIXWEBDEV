DO $migration$
DECLARE
    v_definisi TEXT;
BEGIN
    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran(integer,date[],time[],interval)'::regprocedure
    );
    IF position('EXTRACT(MINUTE FROM p_mulai[i]) <> 0' IN v_definisi) = 0
       OR position('generate_series(0, 1) AS jam(urutan)' IN v_definisi) = 0
       OR position('jam.urutan * interval ''1 hour''' IN v_definisi) = 0
       OR position('(jam.urutan + 1) * interval ''1 hour''' IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'Definisi ajukan_pendaftaran tidak sesuai dengan migrasi jadwal saat ini';
    END IF;
    v_definisi := replace(
        v_definisi,
        'EXTRACT(MINUTE FROM p_mulai[i]) <> 0',
        'EXTRACT(MINUTE FROM p_mulai[i]) NOT IN (0, 30)'
    );
    v_definisi := replace(v_definisi, 'generate_series(0, 1) AS jam(urutan)',
                          'generate_series(0, 3) AS jam(urutan)');
    v_definisi := replace(v_definisi, 'jam.urutan * interval ''1 hour''',
                          'jam.urutan * interval ''30 minutes''');
    v_definisi := replace(v_definisi, '(jam.urutan + 1) * interval ''1 hour''',
                          '(jam.urutan + 1) * interval ''30 minutes''');
    v_definisi := replace(v_definisi, 'interval 1 jam', 'interval 30 menit');
    IF position('interval ''1 hour''' IN v_definisi) > 0
       OR position('generate_series(0, 1)' IN v_definisi) > 0 THEN
        RAISE EXCEPTION 'Gagal memperbarui interval jadwal pendaftaran';
    END IF;
    EXECUTE v_definisi;

    v_definisi := pg_get_functiondef(
        'public.ajukan_pendaftaran_per_matkul(integer,jsonb,interval)'::regprocedure
    );
    IF position('EXTRACT(MINUTE FROM r_sesi.jam_mulai) <> 0' IN v_definisi) = 0
       OR position('generate_series(0, 1) AS jam(urutan)' IN v_definisi) = 0
       OR position('jam.urutan * INTERVAL ''1 hour''' IN v_definisi) = 0
       OR position('(jam.urutan + 1) * INTERVAL ''1 hour''' IN v_definisi) = 0 THEN
        RAISE EXCEPTION 'Definisi ajukan_pendaftaran_per_matkul tidak sesuai dengan migrasi saat ini';
    END IF;
    v_definisi := replace(
        v_definisi,
        'EXTRACT(MINUTE FROM r_sesi.jam_mulai) <> 0',
        'EXTRACT(MINUTE FROM r_sesi.jam_mulai) NOT IN (0, 30)'
    );
    v_definisi := replace(v_definisi, 'generate_series(0, 1) AS jam(urutan)',
                          'generate_series(0, 3) AS jam(urutan)');
    v_definisi := replace(v_definisi, 'jam.urutan * INTERVAL ''1 hour''',
                          'jam.urutan * INTERVAL ''30 minutes''');
    v_definisi := replace(v_definisi, '(jam.urutan + 1) * INTERVAL ''1 hour''',
                          '(jam.urutan + 1) * INTERVAL ''30 minutes''');
    v_definisi := replace(v_definisi, 'interval satu jam', 'interval 30 menit');
    IF position('INTERVAL ''1 hour''' IN v_definisi) > 0
       OR position('generate_series(0, 1)' IN v_definisi) > 0 THEN
        RAISE EXCEPTION 'Gagal memperbarui interval jadwal per mata kuliah';
    END IF;
    EXECUTE v_definisi;
END;
$migration$;
