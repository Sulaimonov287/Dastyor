"""Уведомления: сохраняем в БД, мгновенно шлём по WebSocket,
а если человек не на сайте — отправляем Web Push прямо на телефон."""
import json
import logging
from concurrent.futures import ThreadPoolExecutor

from ..config import settings
from ..db import Json, get_cursor
from ..ws_manager import manager

log = logging.getLogger("dastyor.notify")
_push_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="webpush")


def notify(user_id: int, kind: str, title: str, body: str = "", data: dict | None = None) -> dict:
    data = data or {}
    with get_cursor() as cur:
        cur.execute(
            """INSERT INTO notifications (user_id, kind, title, body, data)
               VALUES (%s, %s, %s, %s, %s) RETURNING *""",
            (user_id, kind, title, body, Json(data)),
        )
        row = cur.fetchone()
    manager.send_threadsafe(user_id, {"type": "notification", "notification": row})
    if not manager.is_online(user_id):
        send_push(user_id, title, body, {"kind": kind, **data})
    return row


def notify_many(notes) -> None:
    """notes: [(user_id, kind, title, body, data)] — отправлять после commit транзакции."""
    for user_id, kind, title, body, data in notes:
        notify(user_id, kind, title, body, data)


def notify_admins(kind: str, title: str, body: str = "", data: dict | None = None) -> None:
    with get_cursor() as cur:
        cur.execute("SELECT id FROM users WHERE role = 'admin' AND NOT is_blocked")
        ids = [r["id"] for r in cur.fetchall()]
    for uid in ids:
        notify(uid, kind, title, body, data)


def send_push(user_id: int, title: str, body: str, data: dict | None = None) -> None:
    """Web Push в фоне (не блокирует запрос)."""
    if settings.push_enabled:
        _push_pool.submit(_send_push_sync, user_id, title, body, data or {})


def _send_push_sync(user_id: int, title: str, body: str, data: dict) -> None:
    from pywebpush import WebPushException, webpush

    with get_cursor() as cur:
        cur.execute("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = %s", (user_id,))
        subs = cur.fetchall()
    payload = json.dumps({"title": title, "body": body, "data": data}, ensure_ascii=False, default=str)
    for sub in subs:
        try:
            webpush(
                subscription_info={"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}},
                data=payload,
                vapid_private_key=str(settings.vapid_private_path),
                vapid_claims={"sub": settings.VAPID_SUBJECT},
                ttl=3600,
            )
        except WebPushException as exc:
            code = getattr(exc.response, "status_code", None)
            if code in (404, 410):  # подписка больше не действует
                with get_cursor() as cur:
                    cur.execute("DELETE FROM push_subscriptions WHERE id = %s", (sub["id"],))
            else:
                log.warning("Web Push не отправлен (user=%s): %s", user_id, exc)
        except Exception:
            log.exception("Ошибка Web Push (user=%s)", user_id)
