CREATE TABLE public.pendaftaran_matkul_paket (
    no_pendaftaran INTEGER NOT NULL
        REFERENCES public.pendaftaran (no_pendaftaran) ON DELETE CASCADE,
    kode_mk VARCHAR(20) NOT NULL
        REFERENCES public.mata_kuliah (kode_mk),
    tutor_nim VARCHAR(20) NOT NULL
        REFERENCES public.tutor (nim),
    paket_sesi_id INTEGER NOT NULL
        REFERENCES public.paket_sesi (paket_sesi_id),
    PRIMARY KEY (no_pendaftaran, kode_mk)
);

CREATE TABLE public.pendaftaran_modul_per_matkul (
    no_pendaftaran INTEGER NOT NULL,
    kode_mk VARCHAR(20) NOT NULL,
    sesi_ke INTEGER NOT NULL CHECK (sesi_ke > 0),
    modul_id VARCHAR(15) NOT NULL REFERENCES public.modul (modul_id),
    PRIMARY KEY (no_pendaftaran, kode_mk, sesi_ke, modul_id),
    UNIQUE (no_pendaftaran, modul_id),
    FOREIGN KEY (no_pendaftaran, kode_mk)
        REFERENCES public.pendaftaran_matkul_paket (no_pendaftaran, kode_mk)
        ON DELETE CASCADE
);

ALTER TABLE public.ketersediaan_tutor
    ADD COLUMN kode_mk VARCHAR(20)
        REFERENCES public.mata_kuliah (kode_mk);

ALTER TABLE public.ketersediaan_tutor
    ADD CONSTRAINT ketersediaan_tutor_pendaftaran_matkul_fkey
    FOREIGN KEY (no_pendaftaran, kode_mk)
    REFERENCES public.pendaftaran_matkul_paket (no_pendaftaran, kode_mk);

CREATE OR REPLACE FUNCTION public.cek_maks_materi()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  batas INT;
  terpakai INT;
BEGIN
  SELECT ps.maks_materi
  INTO batas
  FROM public.pendaftaran_matkul_paket pmp
  JOIN public.paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
  WHERE pmp.no_pendaftaran = NEW.no_pendaftaran
    AND pmp.kode_mk = NEW.kode_mk;

  IF FOUND THEN
    SELECT COUNT(*)
    INTO terpakai
    FROM public.pendaftaran_matkul
    WHERE no_pendaftaran = NEW.no_pendaftaran
      AND kode_mk = NEW.kode_mk;

    IF terpakai >= batas THEN
      RAISE EXCEPTION 'Maksimal % materi untuk paket mata kuliah ini', batas;
    END IF;
    RETURN NEW;
  END IF;

  SELECT ps.maks_materi
  INTO batas
  FROM public.pendaftaran p
  JOIN public.paket_sesi ps USING (paket_sesi_id)
  WHERE p.no_pendaftaran = NEW.no_pendaftaran;

  SELECT COUNT(*)
  INTO terpakai
  FROM public.pendaftaran_matkul
  WHERE no_pendaftaran = NEW.no_pendaftaran;

  IF terpakai >= batas THEN
    RAISE EXCEPTION 'Maksimal % materi untuk paket sesi ini', batas;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ajukan_pendaftaran_per_matkul(
    p_no INTEGER,
    p_sesi JSONB,
    p_batas INTERVAL DEFAULT INTERVAL '24 hours'
)
RETURNS NUMERIC
LANGUAGE plpgsql
AS $function$
DECLARE
  r_pendaftaran public.pendaftaran%ROWTYPE;
  r_matkul RECORD;
  r_sesi RECORD;
  v_min INTEGER;
  v_maks INTEGER;
  v_peserta INTEGER;
  v_jumlah_matkul INTEGER;
  v_jumlah_paket INTEGER;
  v_jumlah_sesi INTEGER;
  v_jumlah_materi INTEGER;
  v_jumlah_materi_wajib INTEGER;
  v_inserted INTEGER;
  v_sesi_hari INTEGER;
  v_awal NUMERIC := 0;
  v_diskon NUMERIC := 0;
  v_final NUMERIC;
BEGIN
  SELECT * INTO r_pendaftaran
  FROM public.pendaftaran
  WHERE no_pendaftaran = p_no
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pendaftaran % tidak ditemukan', p_no;
  END IF;
  IF r_pendaftaran.status <> 'draft' THEN
    RAISE EXCEPTION 'Pendaftaran % berstatus %, bukan draft', p_no, r_pendaftaran.status;
  END IF;

  SELECT min_peserta, maks_peserta
  INTO v_min, v_maks
  FROM public.tipe_paket
  WHERE tipe_paket_id = r_pendaftaran.tipe_paket_id;

  SELECT COUNT(*)
  INTO v_peserta
  FROM public.peserta_pendaftaran
  WHERE no_pendaftaran = p_no;

  IF v_peserta < v_min OR v_peserta > v_maks THEN
    RAISE EXCEPTION 'Jumlah peserta % tidak sesuai paket (% sampai %)', v_peserta, v_min, v_maks;
  END IF;

  SELECT COUNT(*) INTO v_jumlah_matkul
  FROM public.pendaftaran_matkul
  WHERE no_pendaftaran = p_no;

  SELECT COUNT(*) INTO v_jumlah_paket
  FROM public.pendaftaran_matkul_paket
  WHERE no_pendaftaran = p_no;

  IF v_jumlah_matkul = 0 OR v_jumlah_matkul <> v_jumlah_paket THEN
    RAISE EXCEPTION 'Setiap mata kuliah harus memiliki tutor dan paket sesi';
  END IF;

  IF jsonb_typeof(p_sesi) <> 'array' THEN
    RAISE EXCEPTION 'Jadwal per mata kuliah harus berupa daftar sesi';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_sesi) AS x(kode_mk VARCHAR, tanggal DATE, jam_mulai TIME)
    LEFT JOIN public.pendaftaran_matkul_paket pmp
      ON pmp.no_pendaftaran = p_no
     AND pmp.kode_mk = x.kode_mk
    WHERE pmp.kode_mk IS NULL
  ) THEN
    RAISE EXCEPTION 'Jadwal mencakup mata kuliah yang tidak dipilih';
  END IF;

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
  END IF;

  FOR r_matkul IN
    SELECT pmp.kode_mk, pmp.tutor_nim, pmp.paket_sesi_id,
           ps.mode, ps.jumlah_sesi, ps.maks_materi,
           mk.nama_mk
    FROM public.pendaftaran_matkul_paket pmp
    JOIN public.paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
    JOIN public.mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
    WHERE pmp.no_pendaftaran = p_no
    ORDER BY pmp.kode_mk
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.tutor t
      JOIN public.tutor_matkul tm ON tm.tutor_nim = t.nim
      WHERE t.nim = r_matkul.tutor_nim
        AND t.aktif
        AND tm.kode_mk = r_matkul.kode_mk
    ) THEN
      RAISE EXCEPTION 'Tutor tidak aktif atau tidak mengajar mata kuliah %', r_matkul.nama_mk;
    END IF;

    v_jumlah_materi_wajib := CASE r_matkul.mode
      WHEN 'reguler' THEN CASE r_matkul.jumlah_sesi
        WHEN 1 THEN 2
        WHEN 2 THEN 4
        WHEN 3 THEN 7
        ELSE 0
      END
      WHEN 'paham' THEN r_matkul.jumlah_sesi
      ELSE 0
    END;

    SELECT COUNT(*) INTO v_jumlah_materi
    FROM public.pendaftaran_modul_per_matkul
    WHERE no_pendaftaran = p_no
      AND kode_mk = r_matkul.kode_mk;

    IF v_jumlah_materi <> v_jumlah_materi_wajib THEN
      RAISE EXCEPTION 'Mata kuliah % membutuhkan tepat % materi untuk paket ini',
        r_matkul.nama_mk, v_jumlah_materi_wajib;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.pendaftaran_modul_per_matkul pm
      JOIN public.modul m ON m.modul_id = pm.modul_id
      WHERE pm.no_pendaftaran = p_no
        AND pm.kode_mk = r_matkul.kode_mk
        AND m.kode_mk <> r_matkul.kode_mk
    ) THEN
      RAISE EXCEPTION 'Materi yang dipilih tidak sesuai dengan mata kuliah %', r_matkul.nama_mk;
    END IF;

    SELECT COUNT(*) INTO v_jumlah_sesi
    FROM jsonb_to_recordset(p_sesi) AS x(kode_mk VARCHAR, tanggal DATE, jam_mulai TIME)
    WHERE x.kode_mk = r_matkul.kode_mk;

    IF v_jumlah_sesi <> r_matkul.jumlah_sesi THEN
      RAISE EXCEPTION 'Mata kuliah % membutuhkan tepat % jadwal',
        r_matkul.nama_mk, r_matkul.jumlah_sesi;
    END IF;

    IF (
      SELECT COUNT(DISTINCT (x.tanggal, x.jam_mulai))
      FROM jsonb_to_recordset(p_sesi) AS x(kode_mk VARCHAR, tanggal DATE, jam_mulai TIME)
      WHERE x.kode_mk = r_matkul.kode_mk
    ) <> v_jumlah_sesi THEN
      RAISE EXCEPTION 'Jadwal mata kuliah % tidak boleh duplikat', r_matkul.nama_mk;
    END IF;

    v_awal := v_awal + public.hitung_harga_awal(
      r_pendaftaran.tipe_paket_id,
      r_matkul.paket_sesi_id,
      v_peserta
    );

    FOR r_sesi IN
      SELECT x.tanggal, x.jam_mulai
      FROM jsonb_to_recordset(p_sesi) AS x(kode_mk VARCHAR, tanggal DATE, jam_mulai TIME)
      WHERE x.kode_mk = r_matkul.kode_mk
      ORDER BY x.tanggal, x.jam_mulai
    LOOP
      IF r_sesi.tanggal IS NULL OR r_sesi.tanggal < CURRENT_DATE THEN
        RAISE EXCEPTION 'Tanggal sesi mata kuliah % tidak valid', r_matkul.nama_mk;
      END IF;
      IF r_sesi.jam_mulai IS NULL
         OR EXTRACT(MINUTE FROM r_sesi.jam_mulai) <> 0
         OR EXTRACT(SECOND FROM r_sesi.jam_mulai) <> 0
         OR r_sesi.jam_mulai < TIME '08:00'
         OR r_sesi.jam_mulai > TIME '20:00' THEN
        RAISE EXCEPTION 'Jam mulai sesi mata kuliah % harus antara pukul 08.00 dan 20.00 dengan interval satu jam',
          r_matkul.nama_mk;
      END IF;

      PERFORM pg_advisory_xact_lock(
        hashtext(r_matkul.tutor_nim),
        r_sesi.tanggal - DATE '2000-01-01'
      );

      IF EXISTS (
        SELECT 1
        FROM public.hari_libur h
        WHERE h.tanggal = r_sesi.tanggal
      ) THEN
        RAISE EXCEPTION 'Tutor tidak tersedia pada tanggal %', r_sesi.tanggal;
      END IF;

      IF EXISTS (
        SELECT 1
        FROM generate_series(0, 1) AS jam(urutan)
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.pola_jadwal_tutor p
          WHERE p.tutor_nim = r_matkul.tutor_nim
            AND p.hari_ke = EXTRACT(ISODOW FROM r_sesi.tanggal)
            AND p.waktu_mulai <= (r_sesi.jam_mulai + jam.urutan * INTERVAL '1 hour')::TIME
            AND p.waktu_selesai >= (r_sesi.jam_mulai + (jam.urutan + 1) * INTERVAL '1 hour')::TIME
        )
      ) THEN
        RAISE EXCEPTION 'Jadwal % pukul % tidak tersedia untuk mata kuliah %',
          r_sesi.tanggal, r_sesi.jam_mulai, r_matkul.nama_mk;
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.ketersediaan_tutor k
        WHERE k.tutor_nim = r_matkul.tutor_nim
          AND k.tanggal = r_sesi.tanggal
          AND k.status IN ('libur', 'ditahan', 'terpakai')
          AND k.waktu_mulai < r_sesi.jam_mulai + INTERVAL '2 hours'
          AND k.waktu_selesai > r_sesi.jam_mulai
      ) THEN
        RAISE EXCEPTION 'Jadwal % pukul % berbenturan dengan jadwal lain',
          r_sesi.tanggal, r_sesi.jam_mulai;
      END IF;

      SELECT COUNT(*)
      INTO v_sesi_hari
      FROM public.ketersediaan_tutor k
      WHERE k.tutor_nim = r_matkul.tutor_nim
        AND k.tanggal = r_sesi.tanggal
        AND k.status IN ('ditahan', 'terpakai');

      IF v_sesi_hari >= 2 THEN
        RAISE EXCEPTION 'Tutor hanya dapat mengajar maksimal dua sesi pada tanggal %',
          r_sesi.tanggal;
      END IF;

      INSERT INTO public.ketersediaan_tutor (
        tutor_nim, tanggal, waktu_mulai, waktu_selesai, status,
        no_pendaftaran, kode_mk
      )
      VALUES (
        r_matkul.tutor_nim, r_sesi.tanggal, r_sesi.jam_mulai,
        r_sesi.jam_mulai + INTERVAL '2 hours', 'ditahan',
        p_no, r_matkul.kode_mk
      )
      ON CONFLICT DO NOTHING;

      GET DIAGNOSTICS v_inserted = ROW_COUNT;
      IF v_inserted = 0 THEN
        RAISE EXCEPTION 'Jadwal % pukul % tidak tersedia untuk mata kuliah %',
          r_sesi.tanggal, r_sesi.jam_mulai, r_matkul.nama_mk;
      END IF;
    END LOOP;
  END LOOP;

  IF r_pendaftaran.kode_referral IS NOT NULL THEN
    SELECT diskon_persen INTO v_diskon
    FROM public.kode_referral
    WHERE kode = r_pendaftaran.kode_referral;
  END IF;

  v_final := ROUND(v_awal * (1 - COALESCE(v_diskon, 0) / 100), 2);

  UPDATE public.pendaftaran
  SET harga_awal = v_awal,
      harga_final = v_final,
      status = 'menunggu_pembayaran',
      batas_bayar = now() + p_batas
  WHERE no_pendaftaran = p_no;

  RETURN v_final;
END;
$function$;

ALTER FUNCTION public.antrikan_email_tutor(INTEGER)
    RENAME TO antrikan_email_tutor_legacy;

CREATE FUNCTION public.antrikan_email_tutor(p_no INTEGER)
RETURNS VOID
LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
  tutor_row RECORD;
  admin_row RECORD;
  v_tutor_list TEXT;
  v_isi TEXT;
  v_subjek TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pendaftaran_matkul_paket
    WHERE no_pendaftaran = p_no
  ) THEN
    PERFORM public.antrikan_email_tutor_legacy(p_no);
    RETURN;
  END IF;

  SELECT p.no_pendaftaran, p.harga_final, pj.nama AS nama_pj,
         pj.email AS email_pj,
         (SELECT COUNT(*) FROM public.peserta_pendaftaran pp
          WHERE pp.no_pendaftaran = p.no_pendaftaran) AS jumlah_peserta,
         (SELECT string_agg(a.nama || ' (' || a.nim || ')', E'\n  - ' ORDER BY a.nama)
          FROM public.peserta_pendaftaran pp
          JOIN public.anggota a ON a.nim = pp.nim
          WHERE pp.no_pendaftaran = p.no_pendaftaran) AS daftar_peserta
  INTO r
  FROM public.pendaftaran p
  JOIN public.anggota pj ON pj.nim = p.nim
  WHERE p.no_pendaftaran = p_no;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT string_agg(
           mk.nama_mk || ' — ' || a.nama || ' (' || a.email || ')',
           E'\n' ORDER BY mk.nama_mk
         )
  INTO v_tutor_list
  FROM public.pendaftaran_matkul_paket pmp
  JOIN public.mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
  JOIN public.anggota a ON a.nim = pmp.tutor_nim
  WHERE pmp.no_pendaftaran = p_no;

  FOR tutor_row IN
    SELECT a.nim, a.nama, a.email,
           string_agg(
             mk.nama_mk || ' — ' || ps.jumlah_sesi || ' sesi (' || ps.mode || ')',
             E'\n' ORDER BY mk.nama_mk
           ) AS mata_kuliah,
           (SELECT string_agg(
                     mk2.nama_mk || ': ' ||
                     to_char(k.tanggal, 'DD-MM-YYYY') || ' ' ||
                     to_char(k.waktu_mulai, 'HH24:MI') || '-' ||
                     to_char(k.waktu_selesai, 'HH24:MI') || ' WIB',
                     E'\n' ORDER BY k.tanggal, k.waktu_mulai, mk2.nama_mk
                   )
            FROM public.ketersediaan_tutor k
            JOIN public.mata_kuliah mk2 ON mk2.kode_mk = k.kode_mk
            WHERE k.no_pendaftaran = p_no
              AND k.tutor_nim = a.nim
              AND k.status = 'terpakai') AS jadwal
    FROM public.pendaftaran_matkul_paket pmp
    JOIN public.anggota a ON a.nim = pmp.tutor_nim
    JOIN public.mata_kuliah mk ON mk.kode_mk = pmp.kode_mk
    JOIN public.paket_sesi ps ON ps.paket_sesi_id = pmp.paket_sesi_id
    WHERE pmp.no_pendaftaran = p_no
    GROUP BY a.nim, a.nama, a.email
    ORDER BY a.nama
  LOOP
    v_subjek := '[LOGIX] Kelas #' || r.no_pendaftaran || ' - ' || tutor_row.mata_kuliah;
    v_isi := 'LOGIX EDUCATION' || E'\n' ||
             'INFORMASI KELAS BARU' || E'\n\n' ||
             'Halo, ' || tutor_row.nama || '.' || E'\n\n' ||
             'Anda ditugaskan mengajar mata kuliah:' || E'\n' ||
             COALESCE(tutor_row.mata_kuliah, '-') || E'\n\n' ||
             'Penanggung jawab: ' || r.nama_pj || ' (' || r.email_pj || E')' || E'\n' ||
             'Jumlah peserta: ' || r.jumlah_peserta || E'\n' ||
             'Peserta:' || E'\n  - ' || COALESCE(r.daftar_peserta, '-') || E'\n\n' ||
             'JADWAL' || E'\n' || COALESCE(tutor_row.jadwal, 'Jadwal belum tersedia.') || E'\n\n' ||
             'Total pembayaran pendaftaran: Rp ' ||
             replace(to_char(r.harga_final, 'FM999,999,990'), ',', '.') || E'\n' ||
             'Status: LUNAS' || E'\n\n' ||
             'LOGIX Education';

    INSERT INTO public.notifikasi_email (no_pendaftaran, kepada, subjek, isi)
    VALUES (p_no, tutor_row.email, v_subjek, v_isi);
  END LOOP;

  FOR admin_row IN
    SELECT nim, nama, email
    FROM public.anggota
    WHERE is_admin
    ORDER BY nim
  LOOP
    v_isi := 'LOGIX EDUCATION' || E'\n' ||
             'RINGKASAN PENDAFTARAN KELAS' || E'\n\n' ||
             'Pembayaran pendaftaran kelas #' || r.no_pendaftaran ||
             ' telah disetujui.' || E'\n\n' ||
             'Penanggung jawab: ' || r.nama_pj || ' (' || r.email_pj || E')' || E'\n' ||
             'Tutor per mata kuliah:' || E'\n' || COALESCE(v_tutor_list, '-') || E'\n\n' ||
             'Jumlah peserta: ' || r.jumlah_peserta || E'\n' ||
             'Peserta:' || E'\n  - ' || COALESCE(r.daftar_peserta, '-') || E'\n' ||
             'Total pembayaran: Rp ' ||
             replace(to_char(r.harga_final, 'FM999,999,990'), ',', '.') || E'\n' ||
             'Status: LUNAS' || E'\n\n' ||
             'LOGIX Education';

    INSERT INTO public.notifikasi_email (no_pendaftaran, kepada, subjek, isi)
    VALUES (
      p_no, admin_row.email,
      '[LOGIX] Ringkasan pendaftaran kelas #' || r.no_pendaftaran,
      v_isi
    );
  END LOOP;

  PERFORM public.antrikan_email_pelanggan(p_no);
END;
$function$;
