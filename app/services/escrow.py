"""Безопасная сделка: деньги заказчика хранятся на сайте, пока работа не выполнена.

Все функции принимают курсор, чтобы работать внутри одной транзакции,
и возвращают список уведомлений [(user_id, kind, title, body, data)],
которые нужно отправить ПОСЛЕ commit.
"""
from fastapi import HTTPException

from .payments import get_provider

Note = tuple[int, str, str, str, dict]
ACTIVE_STATUSES = ("pending", "held", "disputed", "released", "paid", "confirmed")


def active_payment(cur, task_id: int) -> dict | None:
    cur.execute(
        """SELECT * FROM payments WHERE task_id = %s AND status = ANY(%s)
           ORDER BY id DESC LIMIT 1 FOR UPDATE""",
        (task_id, list(ACTIVE_STATUSES)),
    )
    return cur.fetchone()


def mark_held(cur, payment_id: int) -> list[Note]:
    """Оплата картой прошла — деньги лежат на сайте."""
    cur.execute(
        """UPDATE payments p SET status = 'held', updated_at = now()
           WHERE p.id = %s AND p.method = 'card' AND p.status = 'pending' RETURNING p.*""",
        (payment_id,),
    )
    p = cur.fetchone()
    if p is None:
        raise HTTPException(409, "Платёж уже обработан")
    cur.execute("SELECT title, helper_id FROM tasks WHERE id = %s", (p["task_id"],))
    task = cur.fetchone()
    amount = f"{p['amount']} {p['currency']}"
    notes: list[Note] = [(p["payer_id"], "payment.held", "Оплата прошла — деньги в сейфе",
                          f"{amount} хранятся на сайте. Помощник получит их, когда вы подтвердите выполнение.",
                          {"task_id": p["task_id"]})]
    if task["helper_id"]:
        notes.append((task["helper_id"], "payment.held", "Оплата гарантирована",
                      f"Заказчик внёс {amount} за «{task['title']}». Деньги поступят вам после выполнения.",
                      {"task_id": p["task_id"]}))
    return notes


def release(cur, payment: dict, by_admin: bool = False) -> list[Note]:
    """Перевести деньги из сейфа на баланс помощника."""
    if payment["status"] not in ("held", "disputed") or (payment["status"] == "disputed" and not by_admin):
        raise HTTPException(409, "Эти деньги нельзя перевести")
    cur.execute("SELECT title, helper_id, status FROM tasks WHERE id = %s FOR UPDATE", (payment["task_id"],))
    task = cur.fetchone()
    if not task["helper_id"]:
        raise HTTPException(409, "У просьбы ещё нет помощника")
    if task["status"] == "assigned":  # заказчик подтверждает выполнение сам
        cur.execute("UPDATE tasks SET status = 'done', completed_at = now(), updated_at = now() WHERE id = %s",
                    (payment["task_id"],))
    elif task["status"] != "done" and not by_admin:
        raise HTTPException(409, "Просьба ещё не выполнена")
    cur.execute(
        """UPDATE payments SET status = 'released', payee_id = %s, released_at = now(), updated_at = now()
           WHERE id = %s RETURNING *""",
        (task["helper_id"], payment["id"]),
    )
    p = cur.fetchone()
    amount = f"{p['amount']} {p['currency']}"
    return [
        (task["helper_id"], "payment.released", "Деньги поступили на ваш баланс",
         f"{amount} за «{task['title']}». Их можно вывести в разделе «Кошелёк».", {"task_id": p["task_id"]}),
        (p["payer_id"], "payment.released", "Оплата передана помощнику",
         f"{amount} за «{task['title']}». Спасибо! Оставьте отзыв о помощнике.", {"task_id": p["task_id"]}),
    ]


def refund(cur, payment: dict, reason: str) -> list[Note]:
    """Вернуть деньги из сейфа заказчику."""
    if payment["status"] not in ("held", "disputed"):
        raise HTTPException(409, "Эти деньги нельзя вернуть")
    get_provider().refund(payment)
    cur.execute("UPDATE payments SET status = 'refunded', updated_at = now() WHERE id = %s", (payment["id"],))
    return [(payment["payer_id"], "payment.refunded", "Деньги возвращены",
             f"{payment['amount']} {payment['currency']} вернутся на вашу карту. {reason}",
             {"task_id": payment["task_id"]})]


def cancel_or_refund_for_task(cur, task_id: int, reason: str) -> list[Note]:
    """При отмене просьбы: незавершённые оплаты отменяем, деньги из сейфа возвращаем."""
    notes: list[Note] = []
    cur.execute("SELECT * FROM payments WHERE task_id = %s AND status IN ('pending', 'held', 'disputed') FOR UPDATE",
                (task_id,))
    for p in cur.fetchall():
        if p["status"] == "pending":
            cur.execute("UPDATE payments SET status = 'cancelled', updated_at = now() WHERE id = %s", (p["id"],))
        else:
            notes += refund(cur, p, reason)
    return notes


def wallet(cur, user_id: int) -> dict:
    cur.execute(
        """SELECT
             COALESCE((SELECT sum(amount) FROM payments WHERE payee_id = %(u)s AND status = 'released'), 0) AS earned,
             COALESCE((SELECT sum(amount) FROM payouts WHERE user_id = %(u)s AND status IN ('pending', 'paid')), 0) AS withdrawn,
             COALESCE((SELECT sum(p.amount) FROM payments p JOIN tasks t ON t.id = p.task_id
                       WHERE t.helper_id = %(u)s AND p.status IN ('held', 'disputed')), 0) AS held,
             COALESCE((SELECT sum(amount) FROM payments WHERE payee_id = %(u)s AND status = 'confirmed'), 0) AS cash_received""",
        {"u": user_id},
    )
    w = cur.fetchone()
    w["available"] = w["earned"] - w["withdrawn"]
    return w
