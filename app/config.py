import os
from dataclasses import dataclass, field


def _bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _list_env(name: str, default: list[str]) -> list[str]:
    raw = os.getenv(name)
    if not raw:
        return default
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    app_env: str = field(default_factory=lambda: os.getenv("APP_ENV", "staging"))
    database_url: str = field(
        default_factory=lambda: os.getenv(
            "DATABASE_URL", "postgresql+psycopg://store:store@localhost:5432/store"
        )
    )
    cookie_secure: bool = field(default_factory=lambda: _bool_env("COOKIE_SECURE", True))
    cookie_name: str = field(default_factory=lambda: os.getenv("COOKIE_NAME", "session"))
    session_ttl_hours: int = field(default_factory=lambda: int(os.getenv("SESSION_TTL_HOURS", "8")))
    reservation_ttl_minutes: int = field(
        default_factory=lambda: int(os.getenv("RESERVATION_TTL_MINUTES", "15"))
    )
    login_rate_limit_max: int = field(default_factory=lambda: int(os.getenv("LOGIN_RATE_LIMIT_MAX", "10")))
    login_rate_limit_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "300"))
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _list_env(
            "CORS_ORIGINS", ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8080"]
        )
    )
    webhook_secret: str = field(
        default_factory=lambda: os.getenv("WEBHOOK_SECRET", "staging-sandbox-webhook-secret")
    )
    email_mode: str = field(default_factory=lambda: os.getenv("EMAIL_MODE", "smtp"))  # smtp | log
    smtp_host: str = field(default_factory=lambda: os.getenv("SMTP_HOST", "mailpit"))
    smtp_port: int = field(default_factory=lambda: int(os.getenv("SMTP_PORT", "1025")))
    smtp_from: str = field(default_factory=lambda: os.getenv("SMTP_FROM", "orders@staging-store.local"))
    smtp_user: str | None = field(default_factory=lambda: os.getenv("SMTP_USER") or None)
    smtp_password: str | None = field(default_factory=lambda: os.getenv("SMTP_PASSWORD") or None)
    worker_poll_seconds: float = field(default_factory=lambda: float(os.getenv("WORKER_POLL_SECONDS", "2.0")))
    worker_lease_seconds: int = field(default_factory=lambda: int(os.getenv("WORKER_LEASE_SECONDS", "60")))
    worker_max_attempts: int = field(default_factory=lambda: int(os.getenv("WORKER_MAX_ATTEMPTS", "5")))
    otel_service_name: str = field(default_factory=lambda: os.getenv("OTEL_SERVICE_NAME", "staging-store-api"))
    otel_exporter_otlp_endpoint: str | None = field(
        default_factory=lambda: os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT") or None
    )
    default_currency: str = field(default_factory=lambda: os.getenv("DEFAULT_CURRENCY", "INR"))


settings = Settings()
