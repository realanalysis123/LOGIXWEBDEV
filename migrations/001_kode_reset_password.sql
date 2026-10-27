CREATE TABLE IF NOT EXISTS kode_reset_password (
    id BIGSERIAL PRIMARY KEY,
    nim VARCHAR(15) NOT NULL REFERENCES anggota(nim) ON DELETE CASCADE,
    kode_hash TEXT NOT NULL CHECK (length(kode_hash) = 64),
    dibuat TIMESTAMPTZ NOT NULL DEFAULT now(),
    kadaluarsa_pada TIMESTAMPTZ NOT NULL,
    percobaan SMALLINT NOT NULL DEFAULT 0 CHECK (percobaan >= 0),
    digunakan_pada TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS ix_kode_reset_password_nim_dibuat
    ON kode_reset_password (nim, dibuat DESC);
