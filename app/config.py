import logging
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

log = logging.getLogger("dastyor")


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


class Settings:
    APP_NAME = "Dastyor"

    DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/dastyor")
    DB_POOL_MIN = int(os.getenv("DB_POOL_MIN", "2"))
    DB_POOL_MAX = int(os.getenv("DB_POOL_MAX", "20"))

    JWT_SECRET = os.getenv("JWT_SECRET", "change-me")
    JWT_ALGORITHM = "HS256"
    JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "720"))

    ADMIN_PHONE = os.getenv("ADMIN_PHONE", "+992000000000")
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin12345")
    ADMIN_NAME = os.getenv("ADMIN_NAME", "Супер Админ")

    PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "http://localhost:8000").rstrip("/")
    # Другие адреса (например, с опечаткой), которые перенаправляются на PUBLIC_BASE_URL
    REDIRECT_HOSTS = {h.strip().lower() for h in os.getenv("REDIRECT_HOSTS", "").split(",") if h.strip()}

    UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
    STATIC_DIR = BASE_DIR / "static"
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "8"))

    VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "").strip()
    VAPID_PRIVATE_KEY_FILE = os.getenv("VAPID_PRIVATE_KEY_FILE", "vapid_private.pem")
    VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:admin@dastyor.tj")
    # На сервере: ключи создаются сами при первом запуске и хранятся в VAPID_PRIVATE_KEY_FILE
    VAPID_AUTOGEN = _bool("VAPID_AUTOGEN")

    PAYMENT_PROVIDER = os.getenv("PAYMENT_PROVIDER", "mock")
    CURRENCY = os.getenv("CURRENCY", "TJS")

    REQUIRE_VERIFIED_HELPERS = _bool("REQUIRE_VERIFIED_HELPERS")
    # Кнопки быстрого входа в тестовые аккаунты на странице «Вход»
    DEMO_LOGIN = _bool("DEMO_LOGIN") or _bool("SEED_DEMO")

    TURN_URL = os.getenv("TURN_URL", "").strip()
    TURN_USERNAME = os.getenv("TURN_USERNAME", "")
    TURN_PASSWORD = os.getenv("TURN_PASSWORD", "")

    @property
    def vapid_private_path(self) -> Path:
        p = Path(self.VAPID_PRIVATE_KEY_FILE)
        return p if p.is_absolute() else BASE_DIR / p

    def ensure_vapid(self) -> None:
        """Если VAPID_AUTOGEN=true и публичный ключ не задан — берём/создаём ключи в файле."""
        if self.VAPID_PUBLIC_KEY or not self.VAPID_AUTOGEN:
            return
        import base64

        from cryptography.hazmat.primitives import serialization
        from py_vapid import Vapid01

        path = self.vapid_private_path
        if path.exists():
            v = Vapid01.from_file(str(path))
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            v = Vapid01()
            v.generate_keys()
            v.save_key(str(path))
            log.info("Созданы ключи пуш-уведомлений: %s", path)
        raw = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        self.VAPID_PUBLIC_KEY = base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    @property
    def push_enabled(self) -> bool:
        return bool(self.VAPID_PUBLIC_KEY) and self.vapid_private_path.exists()

    def ice_servers(self) -> list[dict]:
        servers: list[dict] = [{"urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]}]
        if self.TURN_URL:
            servers.append({"urls": self.TURN_URL, "username": self.TURN_USERNAME, "credential": self.TURN_PASSWORD})
        return servers


settings = Settings()

if settings.JWT_SECRET == "change-me":
    log.warning("JWT_SECRET не задан — используется небезопасное значение по умолчанию. Задайте его в .env!")
