ALTER TABLE pendaftaran_modul
    DROP CONSTRAINT pendaftaran_modul_pkey;

ALTER TABLE pendaftaran_modul
    ADD CONSTRAINT pendaftaran_modul_pkey
    PRIMARY KEY (no_pendaftaran, sesi_ke, modul_id);
