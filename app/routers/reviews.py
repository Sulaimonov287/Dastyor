"""Отзывы о помощниках и каталог помощников с рейтингом и уровнем."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ..db import get_cursor
from ..deps import get_current_user
from ..services.notify import notify
from ..services.reputation import stats_sql, with_level

router = APIRouter(prefix="/api", tags=["reviews"])


class ReviewIn(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    text: str | None = Field(None, max_length=2000)


@router.post("/tasks/{task_id}/review")
def leave_review(task_id: int, data: ReviewIn, user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute("SELECT author_id, helper_id, status, title FROM tasks WHERE id = %s", (task_id,))
        task = cur.fetchone()
        if task is None or task["author_id"] != user["id"]:
            raise HTTPException(404, "Просьба не найдена")
        if task["status"] != "done" or not task["helper_id"]:
            raise HTTPException(409, "Отзыв можно оставить после выполнения")
        cur.execute(
            """INSERT INTO reviews (task_id, author_id, helper_id, rating, text) VALUES (%s, %s, %s, %s, %s)
               ON CONFLICT (task_id) DO NOTHING RETURNING *""",
            (task_id, user["id"], task["helper_id"], data.rating, (data.text or "").strip() or None),
        )
        review = cur.fetchone()
    if review is None:
        raise HTTPException(409, "Вы уже оставили отзыв")
    notify(task["helper_id"], "review.new", f"Новый отзыв: {'★' * data.rating}{'☆' * (5 - data.rating)}",
           (data.text or task["title"])[:140], {"task_id": task_id})
    return review


HELPER_FIELDS = f"u.id, u.full_name, u.avatar_path, u.city, u.about, u.is_verified, u.created_at, {stats_sql('u.id')}"


@router.get("/helpers")
def list_helpers(
    city: str | None = None,
    q: str | None = None,
    limit: int = Query(50, ge=1, le=200),
    _: dict = Depends(get_current_user),
):
    where = ["u.role = 'helper'", "NOT u.is_blocked"]
    params: list = []
    if city:
        where.append("lower(u.city) = lower(%s)")
        params.append(city)
    if q:
        where.append("(u.full_name ILIKE %s OR u.about ILIKE %s)")
        params += [f"%{q}%"] * 2
    with get_cursor() as cur:
        cur.execute(
            f"""SELECT * FROM (SELECT {HELPER_FIELDS} FROM users u WHERE {' AND '.join(where)}) s
                ORDER BY is_verified DESC, COALESCE(rating, 0) DESC, done_count DESC, id
                LIMIT %s""",
            (*params, limit),
        )
        return [with_level(r) for r in cur.fetchall()]


@router.get("/helpers/{helper_id}")
def helper_profile(helper_id: int, _: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(f"SELECT {HELPER_FIELDS} FROM users u WHERE u.id = %s AND u.role = 'helper' AND NOT u.is_blocked",
                    (helper_id,))
        h = cur.fetchone()
        if h is None:
            raise HTTPException(404, "Помощник не найден")
        cur.execute(
            """SELECT r.rating, r.text, r.created_at, split_part(a.full_name, ' ', 1) AS author_name,
                      t.category
               FROM reviews r JOIN users a ON a.id = r.author_id JOIN tasks t ON t.id = r.task_id
               WHERE r.helper_id = %s ORDER BY r.id DESC LIMIT 50""",
            (helper_id,),
        )
        h["reviews"] = cur.fetchall()
        cur.execute("SELECT rating, count(*) AS n FROM reviews WHERE helper_id = %s GROUP BY rating", (helper_id,))
        h["distribution"] = {r["rating"]: r["n"] for r in cur.fetchall()}
    return with_level(h)
