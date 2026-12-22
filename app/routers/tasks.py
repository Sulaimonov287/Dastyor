from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ..config import settings
from ..db import get_cursor
from ..deps import get_current_user, require_roles
from ..services import escrow
from ..services.chat import get_or_create_conversation, send_message
from ..services.notify import notify, notify_many
from ..services.reputation import stats_sql, with_level

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

CATEGORIES = {
    "shopping": "Продукты",
    "medicine": "Лекарства",
    "cleaning": "Уборка",
    "escort": "Прогулка и сопровождение",
    "tech": "Помощь с телефоном",
    "repair": "Мелкий ремонт",
    "other": "Другое",
}

TASK_SELECT = """
    SELECT t.*,
           a.full_name AS author_name, a.avatar_path AS author_avatar, a.role AS author_role,
           h.full_name AS helper_name, h.avatar_path AS helper_avatar, h.is_verified AS helper_verified,
           hs.done_count AS helper_done_count, hs.rating AS helper_rating, hs.reviews_count AS helper_reviews_count,
           r.full_name AS relative_name, r.relation AS relative_relation,
           (SELECT rv.rating FROM reviews rv WHERE rv.task_id = t.id) AS my_review_rating,
           (SELECT p.status FROM payments p WHERE p.task_id = t.id AND p.status <> 'cancelled'
            ORDER BY p.id DESC LIMIT 1) AS payment_status,
           (SELECT p.id FROM payments p WHERE p.task_id = t.id AND p.status <> 'cancelled'
            ORDER BY p.id DESC LIMIT 1) AS payment_id,
           (SELECT p.method FROM payments p WHERE p.task_id = t.id AND p.status <> 'cancelled'
            ORDER BY p.id DESC LIMIT 1) AS payment_used_method
    FROM tasks t
    JOIN users a ON a.id = t.author_id
    LEFT JOIN users h ON h.id = t.helper_id
    LEFT JOIN relatives r ON r.id = t.relative_id
    LEFT JOIN LATERAL (SELECT """ + stats_sql("h.id") + """) hs ON t.helper_id IS NOT NULL
"""


class TaskIn(BaseModel):
    category: str
    title: str = Field(..., min_length=3, max_length=150)
    description: str | None = Field(None, max_length=3000)
    relative_id: int | None = None
    city: str | None = Field(None, max_length=80)
    address: str | None = Field(None, max_length=300)
    contact_phone: str | None = Field(None, max_length=30)
    scheduled_at: datetime | None = None
    reward: Decimal = Field(Decimal("0"), ge=0, le=100000)
    payment_method: str = "cash"


def _hide_private(task: dict, viewer: dict) -> dict:
    """Точный адрес и телефон видят только автор, взявший помощник и админ."""
    insider = viewer["role"] == "admin" or viewer["id"] in (task["author_id"], task["helper_id"])
    if not insider:
        task["address"] = None
        task["contact_phone"] = None
    task["category_title"] = CATEGORIES.get(task["category"], task["category"])
    if task["helper_id"]:
        with_level(task, "helper_")
    return task


def _get_task(task_id: int) -> dict:
    with get_cursor() as cur:
        cur.execute(TASK_SELECT + " WHERE t.id = %s", (task_id,))
        task = cur.fetchone()
    if task is None:
        raise HTTPException(404, "Просьба не найдена")
    return task


@router.get("/categories")
def categories():
    return [{"id": k, "title": v} for k, v in CATEGORIES.items()]


@router.post("")
def create_task(data: TaskIn, user: dict = Depends(require_roles("needy", "relative", "admin"))):
    if data.category not in CATEGORIES:
        raise HTTPException(400, "Выберите вид помощи")
    if data.payment_method not in ("cash", "card"):
        raise HTTPException(400, "Неверный способ оплаты")

    city, address, phone = data.city, data.address, data.contact_phone
    with get_cursor() as cur:
        if user["role"] == "relative":
            if not data.relative_id:
                raise HTTPException(400, "Выберите, для кого нужна помощь")
            cur.execute("SELECT * FROM relatives WHERE id = %s AND owner_id = %s", (data.relative_id, user["id"]))
            rel = cur.fetchone()
            if rel is None:
                raise HTTPException(404, "Близкий человек не найден")
            city = city or rel["city"] or user["city"]
            address = address or rel["address"]
            phone = phone or rel["phone"] or user["phone"]
        else:
            city = city or user["city"]
            address = address or user["address"]
            phone = phone or user["phone"]
        if not address:
            raise HTTPException(400, "Укажите адрес, куда прийти")

        cur.execute(
            """INSERT INTO tasks (author_id, relative_id, category, title, description, city, address,
                                  contact_phone, scheduled_at, reward, payment_method)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            (user["id"], data.relative_id if user["role"] == "relative" else None, data.category, data.title.strip(),
             data.description, city, address, phone, data.scheduled_at, data.reward, data.payment_method),
        )
        task_id = cur.fetchone()["id"]

        # Сообщаем помощникам из того же города
        cur.execute(
            "SELECT id FROM users WHERE role = 'helper' AND NOT is_blocked AND lower(city) = lower(%s) LIMIT 500",
            (city or "",),
        )
        helper_ids = [r["id"] for r in cur.fetchall()]

    for hid in helper_ids:
        notify(hid, "task.new", "Новая просьба о помощи", f"{CATEGORIES[data.category]}: {data.title}", {"task_id": task_id})
    return _hide_private(_get_task(task_id), user)


@router.get("")
def list_tasks(
    scope: str = Query("open", pattern="^(open|mine|assigned|all)$"),
    city: str | None = None,
    category: str | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: dict = Depends(get_current_user),
):
    where, params = [], []
    if scope == "open":
        where.append("t.status = 'open'")
    elif scope == "mine":
        where.append("t.author_id = %s")
        params.append(user["id"])
    elif scope == "assigned":
        where.append("t.helper_id = %s")
        params.append(user["id"])
    elif user["role"] != "admin":
        raise HTTPException(403, "Только для администратора")
    if city:
        where.append("lower(t.city) = lower(%s)")
        params.append(city)
    if category:
        where.append("t.category = %s")
        params.append(category)
    sql = TASK_SELECT + (" WHERE " + " AND ".join(where) if where else "")
    sql += """ ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'assigned' THEN 1 ELSE 2 END,
               t.created_at DESC LIMIT %s OFFSET %s"""
    with get_cursor() as cur:
        cur.execute(sql, (*params, limit, offset))
        return [_hide_private(t, user) for t in cur.fetchall()]


@router.get("/{task_id}")
def get_task(task_id: int, user: dict = Depends(get_current_user)):
    task = _get_task(task_id)
    allowed = (user["role"] in ("admin", "helper") and task["status"] == "open") or user["role"] == "admin" \
        or user["id"] in (task["author_id"], task["helper_id"])
    if not allowed:
        raise HTTPException(403, "Нет доступа к этой просьбе")
    return _hide_private(task, user)


@router.post("/{task_id}/take")
def take_task(task_id: int, user: dict = Depends(require_roles("helper"))):
    if settings.REQUIRE_VERIFIED_HELPERS and not user["is_verified"]:
        raise HTTPException(403, "Сначала администратор должен проверить ваш паспорт")
    with get_cursor() as cur:
        cur.execute(
            """UPDATE tasks SET helper_id = %s, status = 'assigned', updated_at = now()
               WHERE id = %s AND status = 'open' AND author_id <> %s RETURNING author_id, title""",
            (user["id"], task_id, user["id"]),
        )
        row = cur.fetchone()
    if row is None:
        raise HTTPException(409, "Эту просьбу уже взял другой помощник")
    conv = get_or_create_conversation(user["id"], row["author_id"], task_id)
    notify(row["author_id"], "task.taken", "Помощник найден!",
           f"{user['full_name']} поможет: {row['title']}", {"task_id": task_id, "conversation_id": conv["id"]})
    task = _hide_private(_get_task(task_id), user)
    if task["payment_status"] == "held":
        notify(user["id"], "payment.held", "Оплата гарантирована",
               f"Заказчик уже внёс {task['reward']} {settings.CURRENCY} на сайт. Деньги поступят вам после выполнения.",
               {"task_id": task_id})
    return {"task": task, "conversation_id": conv["id"]}


class InviteIn(BaseModel):
    helper_id: int


@router.post("/{task_id}/invite")
def invite_helper(task_id: int, data: InviteIn, user: dict = Depends(get_current_user)):
    """Заказчик выбрал помощника в каталоге и предлагает ему свою просьбу."""
    with get_cursor() as cur:
        cur.execute("SELECT title, status FROM tasks WHERE id = %s AND author_id = %s", (task_id, user["id"]))
        task = cur.fetchone()
        cur.execute("SELECT 1 FROM users WHERE id = %s AND role = 'helper' AND NOT is_blocked", (data.helper_id,))
        helper_ok = cur.fetchone() is not None
    if task is None or task["status"] != "open":
        raise HTTPException(409, "Пригласить можно только в открытую просьбу")
    if not helper_ok:
        raise HTTPException(404, "Помощник не найден")
    conv = get_or_create_conversation(user["id"], data.helper_id, task_id)
    send_message(user, conv["id"], f"Здравствуйте! Приглашаю вас помочь с моей просьбой: «{task['title']}». "
                                   "Если сможете — нажмите «Я помогу» в разделе новых просьб.")
    notify(data.helper_id, "task.invite", "Вас просят помочь",
           f"{user['full_name']}: «{task['title']}». Откройте просьбу, чтобы откликнуться.",
           {"task_id": task_id, "conversation_id": conv["id"]})
    return {"ok": True, "conversation_id": conv["id"]}


@router.post("/{task_id}/release")
def release_task(task_id: int, user: dict = Depends(require_roles("helper"))):
    """Помощник отказывается — просьба снова видна всем."""
    with get_cursor() as cur:
        cur.execute(
            """UPDATE tasks SET helper_id = NULL, status = 'open', updated_at = now()
               WHERE id = %s AND helper_id = %s AND status = 'assigned' RETURNING author_id, title""",
            (task_id, user["id"]),
        )
        row = cur.fetchone()
    if row is None:
        raise HTTPException(409, "Нельзя отказаться от этой просьбы")
    notify(row["author_id"], "task.released", "Помощник отказался",
           f"Ищем другого помощника: {row['title']}", {"task_id": task_id})
    return _hide_private(_get_task(task_id), user)


@router.post("/{task_id}/done")
def complete_task(task_id: int, user: dict = Depends(require_roles("helper"))):
    with get_cursor() as cur:
        cur.execute(
            """UPDATE tasks SET status = 'done', completed_at = now(), updated_at = now()
               WHERE id = %s AND helper_id = %s AND status = 'assigned' RETURNING author_id, title, reward""",
            (task_id, user["id"]),
        )
        row = cur.fetchone()
    if row is None:
        raise HTTPException(409, "Нельзя завершить эту просьбу")
    body = f"{user['full_name']} выполнил(а): {row['title']}"
    if row["reward"] > 0:
        body += f". Оплата: {row['reward']} {settings.CURRENCY}"
    notify(row["author_id"], "task.done", "Помощь оказана ✔", body, {"task_id": task_id})
    return _hide_private(_get_task(task_id), user)


@router.post("/{task_id}/cancel")
def cancel_task(task_id: int, user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """UPDATE tasks SET status = 'cancelled', updated_at = now()
               WHERE id = %s AND (author_id = %s OR %s) AND status IN ('open', 'assigned')
               RETURNING helper_id, title""",
            (task_id, user["id"], user["role"] == "admin"),
        )
        row = cur.fetchone()
        if row is None:
            raise HTTPException(409, "Эту просьбу нельзя отменить")
        notes = escrow.cancel_or_refund_for_task(cur, task_id, "Просьба отменена.")
    notify_many(notes)
    if row["helper_id"]:
        notify(row["helper_id"], "task.cancelled", "Просьба отменена", row["title"], {"task_id": task_id})
    return _hide_private(_get_task(task_id), user)
