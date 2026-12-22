from datetime import date

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..db import get_cursor
from ..deps import USER_PUBLIC_FIELDS, USER_SELF_FIELDS, get_current_user, require_roles
from ..storage import delete_file, save_image

router = APIRouter(prefix="/api", tags=["users"])


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    email: str | None = Field(None, max_length=120)
    birth_date: date | None = None
    city: str | None = Field(None, min_length=2, max_length=80)
    address: str | None = Field(None, max_length=300)
    about: str | None = Field(None, max_length=1000)
    passport_number: str | None = Field(None, max_length=40)


@router.patch("/users/me")
def update_me(data: ProfileUpdate, user: dict = Depends(get_current_user)):
    fields = data.model_dump(exclude_unset=True)
    if not fields:
        return user
    sets = ", ".join(f"{k} = %({k})s" for k in fields)  # ключи — только из модели
    with get_cursor() as cur:
        cur.execute(f"UPDATE users SET {sets} WHERE id = %(id)s RETURNING {USER_SELF_FIELDS}", {**fields, "id": user["id"]})
        return cur.fetchone()


def _replace_photo(user_id: int, column: str, subdir: str, file: UploadFile) -> dict:
    new_path = save_image(file, subdir)
    with get_cursor() as cur:
        cur.execute(f"SELECT {column} AS old FROM users WHERE id = %s", (user_id,))
        old = cur.fetchone()["old"]
        extra = ", is_verified = FALSE" if column in ("passport_photo_path", "passport_selfie_path") else ""
        cur.execute(f"UPDATE users SET {column} = %s{extra} WHERE id = %s RETURNING {USER_SELF_FIELDS}", (new_path, user_id))
        updated = cur.fetchone()
    delete_file(old)
    return updated


@router.post("/users/me/avatar")
def upload_avatar(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    return _replace_photo(user["id"], "avatar_path", "avatars", file)


@router.post("/users/me/passport")
def upload_passport(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    """Новое фото паспорта снимает отметку «проверен» — админ проверит заново."""
    return _replace_photo(user["id"], "passport_photo_path", "passports", file)


@router.post("/users/me/passport-selfie")
def upload_passport_selfie(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    """Селфи, где паспорт держат рядом с лицом."""
    return _replace_photo(user["id"], "passport_selfie_path", "passports", file)


@router.get("/users/{user_id}")
def public_profile(user_id: int, _: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(f"SELECT {USER_PUBLIC_FIELDS} FROM users WHERE id = %s AND NOT is_blocked", (user_id,))
        profile = cur.fetchone()
        if profile is None:
            raise HTTPException(404, "Пользователь не найден")
        cur.execute("SELECT count(*) AS n FROM tasks WHERE helper_id = %s AND status = 'done'", (user_id,))
        profile["tasks_done"] = cur.fetchone()["n"]
    return profile


# ---------- Близкие (для роли «родственник») ----------

class RelativeIn(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    relation: str | None = Field(None, max_length=40)
    phone: str | None = Field(None, max_length=30)
    city: str | None = Field(None, max_length=80)
    address: str = Field(..., min_length=3, max_length=300)
    birth_date: date | None = None
    notes: str | None = Field(None, max_length=1000)


relative_only = require_roles("relative")


@router.get("/relatives")
def list_relatives(user: dict = Depends(relative_only)):
    with get_cursor() as cur:
        cur.execute("SELECT * FROM relatives WHERE owner_id = %s ORDER BY id", (user["id"],))
        return cur.fetchall()


@router.post("/relatives")
def add_relative(data: RelativeIn, user: dict = Depends(relative_only)):
    with get_cursor() as cur:
        cur.execute(
            """INSERT INTO relatives (owner_id, full_name, relation, phone, city, address, birth_date, notes)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
            (user["id"], data.full_name, data.relation, data.phone, data.city, data.address, data.birth_date, data.notes),
        )
        return cur.fetchone()


@router.put("/relatives/{rel_id}")
def update_relative(rel_id: int, data: RelativeIn, user: dict = Depends(relative_only)):
    with get_cursor() as cur:
        cur.execute(
            """UPDATE relatives SET full_name=%s, relation=%s, phone=%s, city=%s, address=%s, birth_date=%s, notes=%s
               WHERE id = %s AND owner_id = %s RETURNING *""",
            (data.full_name, data.relation, data.phone, data.city, data.address, data.birth_date, data.notes,
             rel_id, user["id"]),
        )
        row = cur.fetchone()
    if row is None:
        raise HTTPException(404, "Не найдено")
    return row


@router.delete("/relatives/{rel_id}")
def delete_relative(rel_id: int, user: dict = Depends(relative_only)):
    with get_cursor() as cur:
        cur.execute("DELETE FROM relatives WHERE id = %s AND owner_id = %s", (rel_id, user["id"]))
        if cur.rowcount == 0:
            raise HTTPException(404, "Не найдено")
    return {"ok": True}
