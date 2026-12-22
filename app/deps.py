from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .db import get_cursor
from .security import decode_token

_bearer = HTTPBearer(auto_error=False)

ROLES = ("helper", "needy", "relative", "admin")
ROLE_TITLES = {
    "helper": "Помощник",
    "needy": "Нуждается в помощи",
    "relative": "Родственник",
    "admin": "Администратор",
}

# Поля пользователя, которые видит он сам (без хеша пароля)
USER_SELF_FIELDS = (
    "id, role, full_name, phone, email, birth_date, city, address, about, avatar_path, "
    "passport_number, (passport_photo_path IS NOT NULL) AS has_passport_photo, "
    "(passport_selfie_path IS NOT NULL) AS has_passport_selfie, "
    "is_verified, is_blocked, created_at, last_seen_at"
)
# Поля, которые видят другие пользователи (без телефона, адреса и паспорта)
USER_PUBLIC_FIELDS = "id, role, full_name, city, about, avatar_path, is_verified, created_at"


def load_user(user_id: int) -> dict | None:
    with get_cursor() as cur:
        cur.execute(f"SELECT {USER_SELF_FIELDS} FROM users WHERE id = %s", (user_id,))
        return cur.fetchone()


def get_current_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> dict:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Нужно войти в аккаунт")
    user_id = decode_token(creds.credentials)
    user = load_user(user_id) if user_id else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Сессия истекла, войдите заново")
    if user["is_blocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Аккаунт заблокирован администратором")
    return user


def require_roles(*roles: str):
    def checker(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Это действие недоступно для вашей роли")
        return user

    return checker


require_admin = require_roles("admin")
