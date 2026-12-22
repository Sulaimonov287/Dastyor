"""Панель супер-админа: все пользователи, их данные, фото паспортов,
проверка/блокировка, все просьбы и платежи."""
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel

from ..db import get_cursor
from ..deps import ROLES, require_admin
from ..services import escrow
from ..services.notify import notify, notify_many
from ..storage import absolute
from ..ws_manager import manager

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])

ADMIN_USER_FIELDS = (
    "id, role, full_name, phone, email, birth_date, city, address, about, avatar_path, passport_number, "
    "(passport_photo_path IS NOT NULL) AS has_passport_photo, (passport_selfie_path IS NOT NULL) AS has_passport_selfie, "
    "is_verified, is_blocked, created_at, last_seen_at"
)
DOCUMENT_COLUMNS = {"passport": "passport_photo_path", "selfie": "passport_selfie_path"}


@router.get("/stats")
def stats():
    with get_cursor() as cur:
        cur.execute("SELECT role, count(*) AS n FROM users GROUP BY role")
        users = {r["role"]: r["n"] for r in cur.fetchall()}
        cur.execute("SELECT status, count(*) AS n FROM tasks GROUP BY status")
        tasks = {r["status"]: r["n"] for r in cur.fetchall()}
        cur.execute(
            """SELECT method, count(*) AS n, COALESCE(sum(amount), 0) AS total
               FROM payments WHERE status = 'confirmed' GROUP BY method"""
        )
        payments = {r["method"]: {"count": r["n"], "total": r["total"]} for r in cur.fetchall()}
        cur.execute(
            """SELECT count(*) AS n FROM users
               WHERE role <> 'admin' AND passport_photo_path IS NOT NULL AND NOT is_verified AND NOT is_blocked"""
        )
        pending_verification = cur.fetchone()["n"]
        cur.execute(
            """SELECT
                 COALESCE((SELECT sum(amount) FROM payments WHERE status = 'held'), 0) AS escrow_held,
                 COALESCE((SELECT sum(amount) FROM payments WHERE status = 'disputed'), 0) AS escrow_disputed,
                 (SELECT count(*) FROM complaints WHERE status IN ('open', 'in_review')) AS open_complaints,
                 (SELECT count(*) FROM payouts WHERE status = 'pending') AS pending_payouts,
                 COALESCE((SELECT sum(amount) FROM payouts WHERE status = 'pending'), 0) AS pending_payouts_sum"""
        )
        extra = cur.fetchone()
    return {"users": users, "tasks": tasks, "payments": payments, **extra,
            "pending_verification": pending_verification, "online": manager.online_count()}


@router.get("/users")
def list_users(
    role: str | None = None,
    q: str | None = None,
    verified: bool | None = None,
    blocked: bool | None = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    where, params = [], []
    if role:
        where.append("role = %s")
        params.append(role)
    if q:
        where.append("(full_name ILIKE %s OR phone ILIKE %s OR city ILIKE %s OR address ILIKE %s OR passport_number ILIKE %s)")
        params += [f"%{q}%"] * 5
    if verified is not None:
        where.append("is_verified = %s")
        params.append(verified)
    if blocked is not None:
        where.append("is_blocked = %s")
        params.append(blocked)
    cond = (" WHERE " + " AND ".join(where)) if where else ""
    with get_cursor() as cur:
        cur.execute(f"SELECT count(*) AS n FROM users{cond}", params)
        total = cur.fetchone()["n"]
        cur.execute(f"SELECT {ADMIN_USER_FIELDS} FROM users{cond} ORDER BY id DESC LIMIT %s OFFSET %s",
                    (*params, limit, offset))
        items = cur.fetchall()
    for u in items:
        u["online"] = manager.is_online(u["id"])
    return {"total": total, "items": items}


@router.get("/users/{user_id}")
def user_detail(user_id: int):
    with get_cursor() as cur:
        cur.execute(f"SELECT {ADMIN_USER_FIELDS} FROM users WHERE id = %s", (user_id,))
        user = cur.fetchone()
        if user is None:
            raise HTTPException(404, "Пользователь не найден")
        cur.execute("SELECT * FROM relatives WHERE owner_id = %s ORDER BY id", (user_id,))
        user["relatives"] = cur.fetchall()
        cur.execute(
            """SELECT id, title, category, status, reward, created_at,
                      CASE WHEN author_id = %(u)s THEN 'author' ELSE 'helper' END AS as_role
               FROM tasks WHERE author_id = %(u)s OR helper_id = %(u)s ORDER BY id DESC LIMIT 100""",
            {"u": user_id},
        )
        user["tasks"] = cur.fetchall()
        cur.execute(
            """SELECT id, task_id, amount, currency, method, status, created_at,
                      CASE WHEN payer_id = %(u)s THEN 'payer' ELSE 'payee' END AS as_role
               FROM payments WHERE payer_id = %(u)s OR payee_id = %(u)s ORDER BY id DESC LIMIT 100""",
            {"u": user_id},
        )
        user["payments"] = cur.fetchall()
        cur.execute(
            "SELECT count(*) AS n FROM push_subscriptions WHERE user_id = %s", (user_id,))
        user["push_devices"] = cur.fetchone()["n"]
    user["online"] = manager.is_online(user_id)
    return user


@router.get("/users/{user_id}/documents/{kind}")
def user_document(user_id: int, kind: str):
    """kind: passport — разворот паспорта, selfie — селфи с паспортом у лица."""
    column = DOCUMENT_COLUMNS.get(kind)
    if column is None:
        raise HTTPException(404, "Неизвестный документ")
    with get_cursor() as cur:
        cur.execute(f"SELECT {column} AS path FROM users WHERE id = %s", (user_id,))
        row = cur.fetchone()
    if row is None or not row["path"]:
        raise HTTPException(404, "Фото не загружено")
    return FileResponse(absolute(row["path"]), headers={"Cache-Control": "private, no-store"})


class AdminUserUpdate(BaseModel):
    is_verified: bool | None = None
    is_blocked: bool | None = None
    role: str | None = None


@router.patch("/users/{user_id}")
def update_user(user_id: int, data: AdminUserUpdate, admin: dict = Depends(require_admin)):
    fields = data.model_dump(exclude_none=True)
    if not fields:
        raise HTTPException(400, "Нечего менять")
    if "role" in fields and fields["role"] not in ROLES:
        raise HTTPException(400, "Неизвестная роль")
    if user_id == admin["id"] and (fields.get("is_blocked") or fields.get("role", "admin") != "admin"):
        raise HTTPException(400, "Нельзя заблокировать себя или снять с себя роль админа")
    sets = ", ".join(f"{k} = %({k})s" for k in fields)
    with get_cursor() as cur:
        cur.execute(f"UPDATE users SET {sets} WHERE id = %(id)s RETURNING {ADMIN_USER_FIELDS}", {**fields, "id": user_id})
        user = cur.fetchone()
    if user is None:
        raise HTTPException(404, "Пользователь не найден")
    if fields.get("is_verified"):
        notify(user_id, "account.verified", "Ваш аккаунт проверен ✔", "Теперь рядом с вашим именем стоит значок проверки.")
    if fields.get("is_blocked"):
        manager.send_threadsafe(user_id, {"type": "account.blocked"})
    return user


@router.get("/tasks")
def all_tasks(status: str | None = None, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    with get_cursor() as cur:
        cur.execute(
            """SELECT t.*, a.full_name AS author_name, a.phone AS author_phone,
                      h.full_name AS helper_name, h.phone AS helper_phone, r.full_name AS relative_name
               FROM tasks t JOIN users a ON a.id = t.author_id
               LEFT JOIN users h ON h.id = t.helper_id LEFT JOIN relatives r ON r.id = t.relative_id
               WHERE (%s::text IS NULL OR t.status = %s)
               ORDER BY t.id DESC LIMIT %s OFFSET %s""",
            (status, status, limit, offset),
        )
        return cur.fetchall()


@router.get("/payments")
def all_payments(limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    with get_cursor() as cur:
        cur.execute(
            """SELECT p.*, t.title AS task_title, a.full_name AS payer_name, b.full_name AS payee_name
               FROM payments p JOIN tasks t ON t.id = p.task_id
               JOIN users a ON a.id = p.payer_id JOIN users b ON b.id = p.payee_id
               ORDER BY p.id DESC LIMIT %s OFFSET %s""",
            (limit, offset),
        )
        return cur.fetchall()


# ---------- Жалобы и споры ----------

class ComplaintUpdate(BaseModel):
    status: str | None = None            # open | in_review | resolved | police
    admin_note: str | None = None
    payment_action: str | None = None    # release — отдать деньги помощнику, refund — вернуть заказчику


@router.get("/complaints")
def all_complaints(status: str | None = None):
    with get_cursor() as cur:
        cur.execute(
            """SELECT c.*, a.full_name AS author_name, a.phone AS author_phone,
                      b.full_name AS against_name, b.phone AS against_phone, t.title AS task_title,
                      (SELECT p.id FROM payments p WHERE p.task_id = c.task_id AND p.status = 'disputed'
                       ORDER BY p.id DESC LIMIT 1) AS disputed_payment_id,
                      (SELECT p.amount FROM payments p WHERE p.task_id = c.task_id AND p.status = 'disputed'
                       ORDER BY p.id DESC LIMIT 1) AS disputed_amount
               FROM complaints c JOIN users a ON a.id = c.author_id
               LEFT JOIN users b ON b.id = c.against_user_id LEFT JOIN tasks t ON t.id = c.task_id
               WHERE (%s::text IS NULL OR c.status = %s)
               ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END, c.id DESC LIMIT 300""",
            (status, status),
        )
        return cur.fetchall()


@router.patch("/complaints/{complaint_id}")
def update_complaint(complaint_id: int, data: ComplaintUpdate):
    from .complaints import STATUSES
    if data.status and data.status not in STATUSES:
        raise HTTPException(400, "Неизвестный статус")
    if data.payment_action not in (None, "release", "refund"):
        raise HTTPException(400, "Неизвестное действие с деньгами")
    notes = []
    with get_cursor() as cur:
        cur.execute("SELECT * FROM complaints WHERE id = %s FOR UPDATE", (complaint_id,))
        c = cur.fetchone()
        if c is None:
            raise HTTPException(404, "Жалоба не найдена")
        if data.payment_action:
            cur.execute("SELECT * FROM payments WHERE task_id = %s AND status = 'disputed' ORDER BY id DESC LIMIT 1 FOR UPDATE",
                        (c["task_id"],))
            p = cur.fetchone()
            if p is None:
                raise HTTPException(409, "По этой жалобе нет замороженных денег")
            notes += (escrow.release(cur, p, by_admin=True) if data.payment_action == "release"
                      else escrow.refund(cur, p, "Решение администратора по жалобе."))
        status = data.status or c["status"]
        cur.execute(
            """UPDATE complaints SET status = %s, admin_note = COALESCE(%s, admin_note),
                      resolved_at = CASE WHEN %s IN ('resolved', 'police') THEN now() ELSE resolved_at END
               WHERE id = %s RETURNING *""",
            (status, data.admin_note, status, complaint_id),
        )
        c = cur.fetchone()
    notify_many(notes)
    if data.status:
        notify(c["author_id"], "complaint.status", f"Жалоба №{c['id']}: {STATUSES[status]}",
               c["admin_note"] or "", {"complaint_id": c["id"]})
    return c


# ---------- Выплаты помощникам ----------

class PayoutUpdate(BaseModel):
    status: str  # paid | rejected
    admin_note: str | None = None


@router.get("/payouts")
def all_payouts():
    with get_cursor() as cur:
        cur.execute(
            """SELECT po.*, u.full_name, u.phone FROM payouts po JOIN users u ON u.id = po.user_id
               ORDER BY CASE po.status WHEN 'pending' THEN 0 ELSE 1 END, po.id DESC LIMIT 300"""
        )
        return cur.fetchall()


@router.patch("/payouts/{payout_id}")
def update_payout(payout_id: int, data: PayoutUpdate):
    if data.status not in ("paid", "rejected"):
        raise HTTPException(400, "Статус: paid или rejected")
    with get_cursor() as cur:
        cur.execute(
            """UPDATE payouts SET status = %s, admin_note = %s, processed_at = now()
               WHERE id = %s AND status = 'pending' RETURNING *""",
            (data.status, data.admin_note, payout_id),
        )
        po = cur.fetchone()
    if po is None:
        raise HTTPException(409, "Заявка уже обработана")
    if data.status == "paid":
        notify(po["user_id"], "payout.paid", "Деньги отправлены", f"{po['amount']} {po['currency']} → {po['destination']}")
    else:
        notify(po["user_id"], "payout.rejected", "Вывод отклонён",
               (data.admin_note or "Деньги вернулись на баланс.") + f" Сумма: {po['amount']} {po['currency']}")
    return po