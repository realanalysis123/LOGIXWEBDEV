CREATE OR REPLACE FUNCTION public.ajukan_pendaftaran(
  p_no integer,
  p_tanggal date[] DEFAULT '{}'::date[],
  p_mulai time without time zone[] DEFAULT '{}'::time without time zone[],
  p_batas interval DEFAULT '24:00:00'::interval
)
RETURNS numeric
LANGUAGE plpgsql
AS $function$
DECLARE
  r pendaftaran%ROWTYPE;
  v_sesi INT; v_min INT; v_maks INT; v_peserta INT; v_materi INT;
  v_awal NUMERIC; v_diskon NUMERIC; v_final NUMERIC;
  i INT; v_ins INT;
BEGIN
  SELECT * INTO r FROM pendaftaran WHERE no_pendaftaran = p_no FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pendaftaran % tidak ditemukan', p_no; END IF;
  IF r.status <> 'draft' THEN
    RAISE EXCEPTION 'Pendaftaran % berstatus %, bukan draft', p_no, r.status;
  END IF;

  SELECT jumlah_sesi INTO v_sesi FROM paket_sesi WHERE paket_sesi_id = r.paket_sesi_id;
  SELECT min_peserta, maks_peserta INTO v_min, v_maks
  FROM tipe_paket WHERE tipe_paket_id = r.tipe_paket_id;
  SELECT COUNT(*) INTO v_peserta FROM peserta_pendaftaran WHERE no_pendaftaran = p_no;
  SELECT COUNT(*) INTO v_materi FROM pendaftaran_matkul WHERE no_pendaftaran = p_no;

  IF v_peserta < v_min OR v_peserta > v_maks THEN
    RAISE EXCEPTION 'Jumlah peserta % tidak sesuai paket (% sampai %)', v_peserta, v_min, v_maks;
  END IF;
  IF v_materi < 1 THEN RAISE EXCEPTION 'Pilih minimal 1 materi'; END IF;

  IF r.tutor_nim IS NOT NULL THEN
    IF COALESCE(array_length(p_tanggal, 1), 0) <> v_sesi
       OR COALESCE(array_length(p_mulai, 1), 0) <> v_sesi THEN
      RAISE EXCEPTION 'Paket ini membutuhkan tepat % jadwal (tanggal dan jam)', v_sesi;
    END IF;

    FOR i IN 1..v_sesi LOOP
      IF p_tanggal[i] < CURRENT_DATE THEN
        RAISE EXCEPTION 'Tanggal % sudah lewat', p_tanggal[i];
      END IF;
      IF EXTRACT(MINUTE FROM p_mulai[i]) <> 0
         OR EXTRACT(SECOND FROM p_mulai[i]) <> 0 THEN
        RAISE EXCEPTION 'Jam mulai harus menggunakan interval 1 jam';
      END IF;

      PERFORM pg_advisory_xact_lock(
        hashtext(r.tutor_nim),
        p_tanggal[i] - DATE '2000-01-01'
      );

      IF EXISTS (
        SELECT 1 FROM hari_libur h WHERE h.tanggal = p_tanggal[i]
      ) THEN
        RAISE EXCEPTION 'Tutor tidak tersedia pada tanggal %', p_tanggal[i];
      END IF;

      IF EXISTS (
        SELECT 1
        FROM generate_series(0, 1) AS jam(urutan)
        WHERE NOT EXISTS (
          SELECT 1
          FROM pola_jadwal_tutor p
          WHERE p.tutor_nim = r.tutor_nim
            AND p.hari_ke = EXTRACT(ISODOW FROM p_tanggal[i])
            AND p.waktu_mulai <= (
              p_mulai[i] + jam.urutan * interval '1 hour'
            )::time
            AND p.waktu_selesai >= (
              p_mulai[i] + (jam.urutan + 1) * interval '1 hour'
            )::time
        )
      ) THEN
        RAISE EXCEPTION 'Jadwal % pukul % tidak tersedia', p_tanggal[i], p_mulai[i];
      END IF;

      IF EXISTS (
        SELECT 1
        FROM ketersediaan_tutor k
        WHERE k.tutor_nim = r.tutor_nim
          AND k.tanggal = p_tanggal[i]
          AND k.status IN ('libur', 'ditahan', 'terpakai')
          AND k.waktu_mulai < p_mulai[i] + interval '2 hours'
          AND k.waktu_selesai > p_mulai[i]
      ) THEN
        RAISE EXCEPTION 'Jadwal % pukul % berbenturan dengan jadwal lain',
          p_tanggal[i], p_mulai[i];
      END IF;

      INSERT INTO ketersediaan_tutor (
        tutor_nim, tanggal, waktu_mulai, waktu_selesai, status, no_pendaftaran
      )
      VALUES (
        r.tutor_nim, p_tanggal[i], p_mulai[i],
        p_mulai[i] + interval '2 hours', 'ditahan', p_no
      )
      ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS v_ins = ROW_COUNT;
      IF v_ins = 0 THEN
        RAISE EXCEPTION 'Jadwal % pukul % tidak tersedia', p_tanggal[i], p_mulai[i];
      END IF;
    END LOOP;
  END IF;

  IF r.kode_referral IS NOT NULL THEN
    SELECT diskon_persen INTO v_diskon
    FROM kode_referral WHERE kode = r.kode_referral;
  END IF;
  v_awal := hitung_harga_awal(r.tipe_paket_id, r.paket_sesi_id, v_peserta);
  v_final := round(v_awal * (1 - COALESCE(v_diskon, 0) / 100), 2);

  UPDATE pendaftaran
  SET harga_awal = v_awal, harga_final = v_final,
      status = 'menunggu_pembayaran', batas_bayar = now() + p_batas
  WHERE no_pendaftaran = p_no;

  RETURN v_final;
END;
$function$;
