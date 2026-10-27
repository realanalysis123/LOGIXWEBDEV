from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str
    tugas_otomatis: bool = True       # false = matikan penjadwal (mis. saat banyak worker)

settings = Settings()
pool = ConnectionPool(
    settings.database_url, min_size=1, max_size=5, open=False,
    kwargs={"row_factory": dict_row},
)