from pydantic_settings import BaseSettings
from functools import lru_cache
import os


class Settings(BaseSettings):
    APP_NAME: str = "TTKB Veri Ambarı"
    SECRET_KEY: str = "change-me-in-production-very-secret-key-1234567890"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    GEMINI_API_KEY: str = ""
    DATABASE_URL: str = "sqlite+aiosqlite:///./veriambari.db"
    UPLOAD_DIR: str = os.path.join(os.path.dirname(__file__), "uploads")
    CHROMA_DIR: str = os.path.join(os.path.dirname(__file__), "chroma_db")
    FTS_CONTEXT_CHARS: int = 100

    class Config:
        env_file = ".env"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
