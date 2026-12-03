from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    DATABASE_URL: str = (
        "postgresql+psycopg2://unipulse_user:unipulse_password@localhost:5432/unipulse_db"
    )
    JWT_SECRET_KEY: str = "change-me"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60
    SQL_ECHO: bool = False
    APP_TIMEZONE: str = "Europe/Istanbul"  # event times and the Wordle day
    CORS_ORIGINS: str = "http://localhost:5173"  # comma separated


settings = Settings()
