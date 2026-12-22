from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel

from ..config import settings
from ..db import get_cursor
from ..deps import get_current_user

router = APIRouter(prefix="/api", tags=["notifications"])


@router.get("/notifications")
def list_notifications(limit: int = Query(50, ge=1, le=200), user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute("SELECT * FROM notifications WHERE user_id = %s ORDER BY id DESC LIMIT %s", (user["id"], limit))
        items = cur.fetchall()
        cur.execute("SELECT count(*) AS n FROM notifications WHERE user_id = %s AND NOT is_read", (user["id"],))
        unread = cur.fetchone()["n"]
    return {"items": items, "unread": unread}


@router.post("/notifications/read-all")
def read_all(user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute("UPDATE notifications SET is_read = TRUE WHERE user_id = %s AND NOT is_read", (user["id"],))
    return {"ok": True}


@router.post("/notifications/{notification_id}/read")
def read_one(notification_id: int, user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute("UPDATE notifications SET is_read = TRUE WHERE id = %s AND user_id = %s", (notification_id, user["id"]))
    return {"ok": True}


# ---------- Web Push ----------

class PushKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscriptionIn(BaseModel):
    endpoint: str
    keys: PushKeys


@router.get("/push/public-key")
def push_public_key():
    return {"enabled": settings.push_enabled, "public_key": settings.VAPID_PUBLIC_KEY or None}


@router.post("/push/subscribe")
def push_subscribe(sub: PushSubscriptionIn, user_agent: str = Header(""), user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
               VALUES (%s, %s, %s, %s, %s)
               ON CONFLICT (endpoint) DO UPDATE
               SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth""",
            (user["id"], sub.endpoint, sub.keys.p256dh, sub.keys.auth, user_agent[:300]),
        )
    return {"ok": True}


class PushUnsubscribeIn(BaseModel):
    endpoint: str


@router.post("/push/unsubscribe")
def push_unsubscribe(data: PushUnsubscribeIn, user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute("DELETE FROM push_subscriptions WHERE endpoint = %s AND user_id = %s", (data.endpoint, user["id"]))
    return {"ok": True}
