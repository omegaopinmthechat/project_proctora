import os
from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_service_secret: str = Field(..., alias="AI_SERVICE_SECRET")
    node_api_url: str = Field(..., alias="NODE_API_URL")
    node_api_timeout_ms: int = Field(15000, alias="NODE_API_TIMEOUT_MS", gt=0)

    gemini_model: str = Field("gemini-3.5-flash-lite", alias="GEMINI_MODEL")
    gemini_fallback_model: str = Field(
        "gemini-4-hydrogen",
        alias="GEMINI_FALLBACK_MODEL",
    )
    gemini_thinking_level: Literal["minimal", "low", "medium", "high"] = Field(
        "low",
        alias="GEMINI_THINKING_LEVEL",
    )
    ai_rate_limit_enabled: bool = Field(True, alias="AI_RATE_LIMIT_ENABLED")
    google_api_key: str | None = Field(default=None, alias="GOOGLE_API_KEY")
    gemini_api_key: str | None = Field(default=None, alias="GEMINI_API_KEY")

    max_llm_calls_per_turn: int = Field(4, alias="MAX_LLM_CALLS_PER_TURN", ge=1, le=10)
    max_questions_per_turn: int = Field(10, alias="MAX_QUESTIONS_PER_TURN", ge=1, le=30)
    recent_messages_kept: int = Field(6, alias="RECENT_MESSAGES_KEPT", ge=1, le=20)
    web_search_enabled: bool = Field(True, alias="WEB_SEARCH_ENABLED")
    web_search_timeout_ms: int = Field(8000, alias="WEB_SEARCH_TIMEOUT_MS", gt=0)
    tavily_api_key: str | None = Field(default=None, alias="TAVILY_API_KEY")
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = Field(
        "INFO",
        alias="LOG_LEVEL",
    )

    @field_validator("log_level", mode="before")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip().upper()
        return value

    @field_validator("ai_service_secret")
    @classmethod
    def validate_service_secret(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 32:
            raise ValueError("AI_SERVICE_SECRET must be at least 32 characters")
        return cleaned

    @field_validator("node_api_url")
    @classmethod
    def validate_node_api_url(cls, value: str) -> str:
        cleaned = value.strip().rstrip("/")
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("NODE_API_URL must start with http:// or https://")
        return cleaned

    def resolved_google_api_key(self) -> str | None:
        key = (
            self.google_api_key
            or self.gemini_api_key
            or os.environ.get("GOOGLE_API_KEY")
            or os.environ.get("GEMINI_API_KEY")
        )
        if key and key.strip():
            return key.strip()
        return None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
