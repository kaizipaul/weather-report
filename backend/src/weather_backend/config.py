from functools import lru_cache
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql://weather:weather@localhost:5432/weather"
    weatherapi_key: str = ""
    contact: str = "https://github.com/kaizipaul/weather-report"
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    http_timeout_s: float = 20.0

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split(cls, value: object) -> object:
        if isinstance(value, str):
            return [o.strip() for o in value.split(",") if o.strip()]
        return value

    @property
    def user_agent(self) -> str:
        # MET Norway and api.weather.gov turn away anonymous clients.
        return f"weather-report-backend/0.1 ({self.contact})"


@lru_cache
def get_settings() -> Settings:
    return Settings()
