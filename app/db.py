import os

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str
    tugas_otomatis: bool = os.environ.get("VERCEL") != "1"


settings = Settings()
is_serverless = os.environ.get("VERCEL") == "1"
pool = ConnectionPool(
    settings.database_url,
    min_size=0 if is_serverless else 1,
    max_size=3 if is_serverless else 5,
    open=False,
    kwargs={"row_factory": dict_row},
)