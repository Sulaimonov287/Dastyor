"""Общая логика чата — используется и REST-эндпоинтами, и WebSocket."""
from fastapi import HTTPException

from ..db import get_cursor
from ..ws_manager import manager
from .notify import send_push

MAX_MESSAGE_LEN = 4000


def can_talk(me: dict, other_id: int, task_id: int | None = None) -> bool:
    """Писать/звонить можно: админу; тем, у кого есть общее задание;
    помощнику — автору открытой просьбы (чтобы уточнить детали)."""
    if me["role"] == "admin":
        return True
    with get_cursor() as cur:
        cur.execute("SELECT role FROM users WHERE id = %s", (other_id,))
        other = cur.fetchone()
        if other is None:
            return False
        if other["role"] == "admin":
            return True
        # Заказчик выбирает помощника в каталоге и пишет ему первым
        if me["role"] in ("needy", "relative") and other["role"] == "helper":
            return True
        # Уже есть переписка — можно отвечать и звонить
        cur.execute("SELECT 1 FROM conversations WHERE user_low = %s AND user_high = %s",
                    (min(me["id"], other_id), max(me["id"], other_id)))
        if cur.fetchone():
            return True
        cur.execute(
            """SELECT 1 FROM tasks
               WHERE (author_id = %(a)s AND helper_id = %(b)s) OR (author_id = %(b)s AND helper_id = %(a)s)
               LIMIT 1""",
            {"a": me["id"], "b": other_id},
        )
        if cur.fetchone():
            return True
        if task_id and me["role"] == "helper":
            cur.execute("SELECT 1 FROM tasks WHERE id = %s AND author_id = %s AND status = 'open'", (task_id, other_id))
            return cur.fetchone() is not None
    return False


def get_or_create_conversation(a: int, b: int, task_id: int | None = None) -> dict:
    if a == b:
        raise HTTPException(400, "Нельзя написать самому себе")
    low, high = min(a, b), max(a, b)
    with get_cursor() as cur:
        cur.execute(
            """INSERT INTO conversations (user_low, user_high, task_id) VALUES (%s, %s, %s)
               ON CONFLICT (user_low, user_high)
               DO UPDATE SET task_id = COALESCE(EXCLUDED.task_id, conversations.task_id)
               RETURNING *""",
            (low, high, task_id),
        )
        return cur.fetchone()


def get_conversation_for(user_id: int, conversation_id: int) -> dict:
    with get_cursor() as cur:
        cur.execute(
            "SELECT * FROM conversations WHERE id = %s AND %s IN (user_low, user_high)",
            (conversation_id, user_id),
        )
        conv = cur.fetchone()
    if conv is None:
        raise HTTPException(404, "Чат не найден")
    return conv


def other_participant(conv: dict, user_id: int) -> int:
    return conv["user_high"] if conv["user_low"] == user_id else conv["user_low"]


def send_message(me: dict, conversation_id: int, body: str, client_id: str | None = None) -> dict:
    body = (body or "").strip()
    if not body:
        raise HTTPException(400, "Пустое сообщение")
    if len(body) > MAX_MESSAGE_LEN:
        raise HTTPException(400, "Сообщение слишком длинное")
    conv = get_conversation_for(me["id"], conversation_id)
    other_id = other_participant(conv, me["id"])
    with get_cursor() as cur:
        cur.execute(
            "INSERT INTO messages (conversation_id, sender_id, body) VALUES (%s, %s, %s) RETURNING *",
            (conversation_id, me["id"], body),
        )
        msg = cur.fetchone()
        cur.execute("UPDATE conversations SET last_message_at = %s WHERE id = %s", (msg["created_at"], conversation_id))

    payload = {"type": "chat.message", "message": msg, "client_id": client_id,
               "sender": {"id": me["id"], "full_name": me["full_name"], "avatar_path": me.get("avatar_path")}}
    manager.send_threadsafe(me["id"], payload)
    manager.send_threadsafe(other_id, payload)
    if not manager.is_online(other_id):
        send_push(other_id, f"Сообщение от {me['full_name']}", body[:140],
                  {"kind": "chat", "conversation_id": conversation_id})
    return msg


def mark_read(user_id: int, conversation_id: int) -> int:
    conv = get_conversation_for(user_id, conversation_id)
    with get_cursor() as cur:
        cur.execute(
            """UPDATE messages SET read_at = now()
               WHERE conversation_id = %s AND sender_id <> %s AND read_at IS NULL""",
            (conversation_id, user_id),
        )
        count = cur.rowcount
    if count:
        manager.send_threadsafe(other_participant(conv, user_id),
                                {"type": "chat.read", "conversation_id": conversation_id, "reader_id": user_id})
    return count
