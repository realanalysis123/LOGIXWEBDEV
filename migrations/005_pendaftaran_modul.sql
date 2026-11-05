CREATE TABLE IF NOT EXISTS pendaftaran_modul (
    no_pendaftaran INTEGER NOT NULL
        REFERENCES pendaftaran (no_pendaftaran) ON DELETE CASCADE,
    sesi_ke INTEGER NOT NULL CHECK (sesi_ke > 0),
    modul_id TEXT NOT NULL,
    PRIMARY KEY (no_pendaftaran, sesi_ke),
    UNIQUE (no_pendaftaran, modul_id)
);
