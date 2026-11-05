ALTER TABLE public.pendaftaran
    ADD COLUMN jenis_kelas VARCHAR(10)
    CHECK (jenis_kelas IN ('online', 'offline') OR jenis_kelas IS NULL);

CREATE OR REPLACE FUNCTION public.konfirmasi_pembayaran(
    p_no integer,
    p_metode character varying
)
RETURNS integer
LANGUAGE plpgsql
AS $function$
DECLARE
  r pendaftaran%ROWTYPE;
  v_kelas integer;
BEGIN
  SELECT * INTO r
  FROM pendaftaran
  WHERE no_pendaftaran = p_no
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pendaftaran % tidak ditemukan', p_no;
  END IF;
  IF r.status <> 'menunggu_pembayaran' THEN
    RAISE EXCEPTION 'Pendaftaran % berstatus %, tidak bisa dibayar', p_no, r.status;
  END IF;
  IF r.batas_bayar < now() THEN
    RAISE EXCEPTION 'Batas pembayaran pendaftaran % sudah lewat', p_no;
  END IF;

  INSERT INTO pembayaran (no_pendaftaran, metode_pembayaran, total)
  VALUES (p_no, p_metode, r.harga_final);

  UPDATE ketersediaan_tutor
  SET status = 'terpakai'
  WHERE no_pendaftaran = p_no AND status = 'ditahan';

  UPDATE pendaftaran
  SET status = 'lunas'
  WHERE no_pendaftaran = p_no;

  INSERT INTO kelas_bimbel (no_pendaftaran, kapasitas, jenis)
  SELECT p_no, COUNT(*), r.jenis_kelas
  FROM peserta_pendaftaran
  WHERE no_pendaftaran = p_no
  RETURNING kelas_id INTO v_kelas;

  IF r.jenis_kelas = 'online' THEN
    INSERT INTO kelas_online (kelas_id) VALUES (v_kelas);
  ELSIF r.jenis_kelas = 'offline' THEN
    INSERT INTO kelas_offline (kelas_id) VALUES (v_kelas);
  END IF;

  INSERT INTO jadwal (kelas_id, slot_id, tanggal, waktu_mulai, waktu_selesai)
  SELECT v_kelas, slot_id, tanggal, waktu_mulai, waktu_selesai
  FROM ketersediaan_tutor
  WHERE no_pendaftaran = p_no AND status = 'terpakai';

  PERFORM antrikan_email_tutor(p_no);
  RETURN v_kelas;
END;
$function$;
