"""Жалобы и споры.

Если кого-то обманули: пользователь подаёт жалобу -> деньги в сейфе замораживаются ->
администратор разбирается (вернуть деньги / отдать помощнику / передать в полицию).
Для полиции пользователь может распечатать заявление с данными по делу.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..db import get_cursor
from ..deps import get_current_user
from ..services import escrow
from ..services.notify import notify, notify_admins

router = APIRouter(prefix="/api/complaints", tags=["complaints"])

REASONS = {
    "not_done": "Работа не выполнена",
    "not_paid": "Мне не заплатили",
    "fraud": "Обман / мошенничество",
    "behavior": "Грубость или угрозы",
    "damage": "Порча или кража вещей",
    "other": "Другое",
}
STATUSES = {"open": "Принята", "in_review": "На рассмотрении", "resolved": "Решена", "police": "Передана в полицию"}


class ComplaintIn(BaseModel):
    task_id: int | None = None
    against_user_id: int | None = None
    reason: str
    description: str = Field(..., min_length=10, max_length=5000)


@router.get("/reasons")
def reasons():
    return [{"id": k, "title": v} for k, v in REASONS.items()]


@router.post("")
def create_complaint(data: ComplaintIn, user: dict = Depends(get_current_user)):
    if data.reason not in REASONS:
        raise HTTPException(400, "Выберите причину жалобы")
    against = data.against_user_id
    frozen_helper = None
    with get_cursor() as cur:
        if data.task_id:
            cur.execute("SELECT author_id, helper_id, title FROM tasks WHERE id = %s", (data.task_id,))
            task = cur.fetchone()
            if task is None or user["id"] not in (task["author_id"], task["helper_id"]):
                raise HTTPException(404, "Просьба не найдена")
            against = task["helper_id"] if user["id"] == task["author_id"] else task["author_id"]
            # Замораживаем деньги в сейфе до решения администратора
            p = escrow.active_payment(cur, data.task_id)
            if p and p["status"] == "held":
                cur.execute("UPDATE payments SET status = 'disputed', updated_at = now() WHERE id = %s", (p["id"],))
                frozen_helper = task["helper_id"]
        if against is None:
            raise HTTPException(400, "На кого жалоба?")
        if against == user["id"]:
            raise HTTPException(400, "Нельзя пожаловаться на себя")
        cur.execute(
            """INSERT INTO complaints (task_id, author_id, against_user_id, reason, description)
               VALUES (%s, %s, %s, %s, %s) RETURNING *""",
            (data.task_id, user["id"], against, data.reason, data.description.strip()),
        )
        complaint = cur.fetchone()

    notify_admins("complaint.new", f"Жалоба №{complaint['id']}: {REASONS[data.reason]}",
                  f"От {user['full_name']}", {"complaint_id": complaint["id"]})
    if frozen_helper:
        notify(frozen_helper, "payment.disputed", "Оплата заморожена",
               "По просьбе открыт спор. Администратор свяжется с вами и примет решение.", {"task_id": data.task_id})
    return complaint


@router.get("")
def my_complaints(user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """SELECT c.*, u.full_name AS against_name, t.title AS task_title
               FROM complaints c LEFT JOIN users u ON u.id = c.against_user_id LEFT JOIN tasks t ON t.id = c.task_id
               WHERE c.author_id = %s ORDER BY c.id DESC""",
            (user["id"],),
        )
        return cur.fetchall()


@router.get("/{complaint_id}/report")
def police_report(complaint_id: int, user: dict = Depends(get_current_user)):
    """Данные для заявления в полицию. Доступно автору жалобы и администратору.
    Паспортные данные второй стороны сюда НЕ входят — их полиция запрашивает у администратора."""
    with get_cursor() as cur:
        cur.execute("SELECT * FROM complaints WHERE id = %s", (complaint_id,))
        c = cur.fetchone()
        if c is None or (c["author_id"] != user["id"] and user["role"] != "admin"):
            raise HTTPException(404, "Жалоба не найдена")
        person = "SELECT id, full_name, phone, city, address, role FROM users WHERE id = %s"
        cur.execute(person, (c["author_id"],))
        applicant = cur.fetchone()
        against = None
        if c["against_user_id"]:
            cur.execute("SELECT id, full_name, phone, city, role FROM users WHERE id = %s", (c["against_user_id"],))
            against = cur.fetchone()
        task = payments = None
        messages = []
        if c["task_id"]:
            cur.execute("SELECT id, title, description, category, city, address, scheduled_at, created_at, "
                        "completed_at, status, reward FROM tasks WHERE id = %s", (c["task_id"],))
            task = cur.fetchone()
            cur.execute("SELECT id, amount, currency, method, status, created_at FROM payments WHERE task_id = %s "
                        "ORDER BY id", (c["task_id"],))
            payments = cur.fetchall()
        if against:
            low, high = sorted((c["author_id"], against["id"]))
            cur.execute(
                """SELECT m.created_at, m.body, s.full_name AS sender FROM messages m
                   JOIN conversations cv ON cv.id = m.conversation_id JOIN users s ON s.id = m.sender_id
                   WHERE cv.user_low = %s AND cv.user_high = %s ORDER BY m.id DESC LIMIT 100""",
                (low, high),
            )
            messages = list(reversed(cur.fetchall()))
    c["reason_title"] = REASONS[c["reason"]]
    c["status_title"] = STATUSES[c["status"]]
    return {"complaint": c, "applicant": applicant, "against": against, "task": task,
            "payments": payments or [], "messages": messages}
