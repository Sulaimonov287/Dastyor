from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from ..config import settings
from ..db import get_cursor
from ..demo import DEMO_ACCOUNTS, DEMO_PASSWORD
from ..deps import USER_SELF_FIELDS, get_current_user
from ..security import create_token, hash_password, normalize_phone, verify_password
from ..storage import delete_file, save_image

router = APIRouter(prefix="/api/auth", tags=["auth"])

SELF_REGISTER_ROLES = ("helper", "needy", "relative")
# Кому при регистрации обязательно нужны фото паспорта и селфи с паспортом.
# Пожилым (needy) — по желанию, чтобы не усложнять им вход.
DOCS_REQUIRED_ROLES = ("helper", "relative")


class LoginIn(BaseModel):
    phone: str
    password: str


@router.post("/register")
def register(
    role: str = Form(...),
    full_name: str = Form(..., min_length=2, max_length=120),
    phone: str = Form(...),
    password: str = Form(..., min_length=6, max_length=128),
    city: str = Form(..., min_length=2, max_length=80),
    address: str = Form("", max_length=300),
    email: str = Form("", max_length=120),
    birth_date: date | None = Form(None),
    passport_number: str = Form("", max_length=40),
    about: str = Form("", max_length=1000),
    avatar: UploadFile | None = File(None),
    passport_photo: UploadFile | None = File(None),
    passport_selfie: UploadFile | None = File(None),
):
    if role not in SELF_REGISTER_ROLES:
        raise HTTPException(400, "Выберите роль")
    has = lambda f: f is not None and bool(f.filename)  # noqa: E731
    if role in DOCS_REQUIRED_ROLES and not (has(passport_photo) and has(passport_selfie)):
        raise HTTPException(400, "Загрузите фото паспорта и селфи с паспортом рядом с лицом")
    phone = normalize_phone(phone)
    if len(phone) < 9:
        raise HTTPException(400, "Проверьте номер телефона")

    with get_cursor() as cur:
        cur.execute("SELECT 1 FROM users WHERE phone = %s", (phone,))
        if cur.fetchone():
            raise HTTPException(409, "Этот номер уже зарегистрирован. Попробуйте войти.")

    saved: list[str] = []
    try:
        avatar_path = save_image(avatar, "avatars") if has(avatar) else None
        passport_path = save_image(passport_photo, "passports") if has(passport_photo) else None
        selfie_path = save_image(passport_selfie, "passports") if has(passport_selfie) else None
        saved = [p for p in (avatar_path, passport_path, selfie_path) if p]
        with get_cursor() as cur:
            cur.execute(
                f"""INSERT INTO users (role, full_name, phone, email, password_hash, birth_date, city, address,
                                       about, avatar_path, passport_number, passport_photo_path, passport_selfie_path)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING {USER_SELF_FIELDS}""",
                (role, full_name.strip(), phone, email.strip() or None, hash_password(password), birth_date,
                 city.strip(), address.strip() or None, about.strip() or None, avatar_path,
                 passport_number.strip() or None, passport_path, selfie_path),
            )
            user = cur.fetchone()
    except Exception:
        for p in saved:
            delete_file(p)
        raise
    return {"token": create_token(user["id"], user["role"]), "user": user}


@router.get("/demo-accounts")
def demo_accounts():
    """Тестовые аккаунты для входа одним нажатием (если включены демо-данные)."""
    if not settings.DEMO_LOGIN:
        return {"enabled": False, "accounts": []}
    hints = {normalize_phone(p): h for p, h in DEMO_ACCOUNTS}
    with get_cursor() as cur:
        cur.execute(
            "SELECT phone, role, full_name, city, is_verified FROM users "
            "WHERE phone = ANY(%s) AND NOT is_blocked", (list(hints),))
        rows = {r["phone"]: r for r in cur.fetchall()}
    accounts = [{**rows[p], "hint": hints[p]} for p in hints if p in rows]
    return {"enabled": bool(accounts), "password": DEMO_PASSWORD, "accounts": accounts}


@router.post("/login")
def login(data: LoginIn):
    phone = normalize_phone(data.phone)
    with get_cursor() as cur:
        cur.execute("SELECT id, role, password_hash, is_blocked FROM users WHERE phone = %s", (phone,))
        row = cur.fetchone()
    if row is None or not verify_password(data.password, row["password_hash"]):
        raise HTTPException(401, "Неверный номер телефона или пароль")
    if row["is_blocked"]:
        raise HTTPException(403, "Аккаунт заблокирован администратором")
    with get_cursor() as cur:
        cur.execute(f"UPDATE users SET last_seen_at = now() WHERE id = %s RETURNING {USER_SELF_FIELDS}", (row["id"],))
        user = cur.fetchone()
    return {"token": create_token(row["id"], row["role"]), "user": user}


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return user
