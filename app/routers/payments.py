"""Оплата помощи.

Картой (безопасная сделка): заказчик платит заранее -> деньги ХРАНЯТСЯ НА САЙТЕ (held) ->
  заказчик подтверждает выполнение -> деньги на балансе помощника (released) -> помощник выводит.
  Отмена просьбы или решение по жалобе -> деньги возвращаются заказчику (refunded).
Наличными: заказчик отмечает «отдал» (paid) -> помощник подтверждает получение (confirmed).
"""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..config import settings
from ..db import get_cursor
from ..deps import get_current_user, require_roles
from ..services import escrow
from ..services.notify import notify, notify_admins, notify_many
from ..services.payments import get_provider

router = APIRouter(prefix="/api", tags=["payments"])


class PaymentIn(BaseModel):
    task_id: int
    method: str  # cash | card


@router.post("/payments")
def create_payment(data: PaymentIn, user: dict = Depends(get_current_user)):
    if data.method not in ("cash", "card"):
        raise HTTPException(400, "Выберите: картой или наличными")
    with get_cursor() as cur:
        cur.execute("SELECT * FROM tasks WHERE id = %s FOR UPDATE", (data.task_id,))
        task = cur.fetchone()
        if task is None or task["author_id"] != user["id"]:
            raise HTTPException(404, "Просьба не найдена")
        if task["reward"] <= 0:
            raise HTTPException(409, "Эта помощь бесплатная — оплачивать не нужно")
        if data.method == "card" and task["status"] not in ("open", "assigned", "done"):
            raise HTTPException(409, "Эту просьбу уже нельзя оплатить")
        if data.method == "cash" and (task["status"] not in ("assigned", "done") or not task["helper_id"]):
            raise HTTPException(409, "Наличными можно оплатить, когда помощник взял просьбу")

        existing = escrow.active_payment(cur, task["id"])
        if existing and existing["status"] != "pending":
            raise HTTPException(409, "Эта просьба уже оплачена")
        if existing:  # незавершённая оплата картой — заменяем
            cur.execute("UPDATE payments SET status = 'cancelled', updated_at = now() WHERE id = %s", (existing["id"],))

        is_card = data.method == "card"
        cur.execute(
            """INSERT INTO payments (task_id, payer_id, payee_id, amount, currency, method, status, provider)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
            (task["id"], user["id"], task["helper_id"], task["reward"], settings.CURRENCY, data.method,
             "pending" if is_card else "paid", get_provider().name if is_card else None),
        )
        payment = cur.fetchone()
        redirect_url = None
        if is_card:
            checkout = get_provider().create_checkout(payment)
            cur.execute("UPDATE payments SET provider_ref = %s WHERE id = %s", (checkout["provider_ref"], payment["id"]))
            redirect_url = checkout["redirect_url"]

    if not is_card:
        notify(task["helper_id"], "payment.cash", "Вам передали наличные",
               f"{payment['amount']} {payment['currency']} за «{task['title']}». Подтвердите получение.",
               {"task_id": task["id"], "payment_id": payment["id"]})
    return {"payment": payment, "redirect_url": redirect_url}


@router.post("/payments/{payment_id}/release")
def release_payment(payment_id: int, user: dict = Depends(get_current_user)):
    """Заказчик подтверждает: работа выполнена — переведите деньги помощнику."""
    with get_cursor() as cur:
        cur.execute("SELECT * FROM payments WHERE id = %s FOR UPDATE", (payment_id,))
        p = cur.fetchone()
        if p is None or p["payer_id"] != user["id"]:
            raise HTTPException(404, "Платёж не найден")
        notes = escrow.release(cur, p)
    notify_many(notes)
    return {"ok": True}


@router.post("/payments/{payment_id}/confirm-cash")
def confirm_cash(payment_id: int, user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """UPDATE payments SET status = 'confirmed', updated_at = now()
               WHERE id = %s AND payee_id = %s AND method = 'cash' AND status = 'paid' RETURNING *""",
            (payment_id, user["id"]),
        )
        payment = cur.fetchone()
    if payment is None:
        raise HTTPException(409, "Нечего подтверждать")
    notify(payment["payer_id"], "payment.confirmed", "Помощник получил оплату",
           f"{payment['amount']} {payment['currency']} — спасибо!", {"task_id": payment["task_id"]})
    return payment


@router.get("/payments/{payment_id}")
def get_payment(payment_id: int, user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """SELECT p.*, t.title AS task_title, t.helper_id, u.full_name AS helper_name
               FROM payments p JOIN tasks t ON t.id = p.task_id LEFT JOIN users u ON u.id = t.helper_id
               WHERE p.id = %s""",
            (payment_id,),
        )
        p = cur.fetchone()
    if p is None or (user["id"] not in (p["payer_id"], p["payee_id"], p["helper_id"]) and user["role"] != "admin"):
        raise HTTPException(404, "Платёж не найден")
    return p


@router.post("/payments/{payment_id}/mock-complete")
def mock_complete(payment_id: int, user: dict = Depends(get_current_user)):
    """ТОЛЬКО тестовый режим: имитирует успешную оплату картой (деньги уходят в сейф)."""
    if settings.PAYMENT_PROVIDER != "mock":
        raise HTTPException(404, "Not found")
    with get_cursor() as cur:
        cur.execute("SELECT payer_id FROM payments WHERE id = %s", (payment_id,))
        row = cur.fetchone()
        if row is None or row["payer_id"] != user["id"]:
            raise HTTPException(404, "Платёж не найден")
        notes = escrow.mark_held(cur, payment_id)
    notify_many(notes)
    return {"ok": True, "status": "held"}


@router.get("/payments")
def my_payments(user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """SELECT p.*, t.title AS task_title FROM payments p JOIN tasks t ON t.id = p.task_id
               WHERE p.payer_id = %(me)s OR p.payee_id = %(me)s OR (t.helper_id = %(me)s AND p.status IN ('held','disputed'))
               ORDER BY p.id DESC LIMIT 100""",
            {"me": user["id"]},
        )
        return cur.fetchall()


# ---------- Кошелёк помощника ----------

helper_only = require_roles("helper")


class PayoutIn(BaseModel):
    amount: Decimal = Field(..., gt=0, le=1_000_000)
    destination: str = Field(..., min_length=6, max_length=60)


@router.get("/wallet")
def my_wallet(user: dict = Depends(helper_only)):
    with get_cursor() as cur:
        w = escrow.wallet(cur, user["id"])
        cur.execute("SELECT * FROM payouts WHERE user_id = %s ORDER BY id DESC LIMIT 50", (user["id"],))
        w["payouts"] = cur.fetchall()
        cur.execute(
            """SELECT p.id, p.amount, p.currency, p.method, p.status, p.updated_at, t.title AS task_title
               FROM payments p JOIN tasks t ON t.id = p.task_id
               WHERE (p.payee_id = %(u)s AND p.status IN ('released', 'confirmed', 'paid'))
                  OR (t.helper_id = %(u)s AND p.status IN ('held', 'disputed'))
               ORDER BY p.updated_at DESC LIMIT 50""",
            {"u": user["id"]},
        )
        w["history"] = cur.fetchall()
    w["currency"] = settings.CURRENCY
    return w


@router.post("/wallet/payouts")
def request_payout(data: PayoutIn, user: dict = Depends(helper_only)):
    with get_cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(%s)", (user["id"],))  # защита от двойного вывода
        w = escrow.wallet(cur, user["id"])
        if data.amount > w["available"]:
            raise HTTPException(409, f"Доступно для вывода: {w['available']} {settings.CURRENCY}")
        cur.execute(
            "INSERT INTO payouts (user_id, amount, currency, destination) VALUES (%s, %s, %s, %s) RETURNING *",
            (user["id"], data.amount, settings.CURRENCY, data.destination.strip()),
        )
        payout = cur.fetchone()
    notify_admins("payout.new", "Заявка на вывод денег", f"{user['full_name']}: {data.amount} {settings.CURRENCY}",
                  {"payout_id": payout["id"]})
    return payout
