from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ..db import get_cursor
from ..deps import get_current_user
from ..services import chat as chat_service
from ..ws_manager import manager

router = APIRouter(prefix="/api/chats", tags=["chat"])


class StartChatIn(BaseModel):
    user_id: int
    task_id: int | None = None


class MessageIn(BaseModel):
    body: str = Field(..., min_length=1, max_length=chat_service.MAX_MESSAGE_LEN)


@router.get("")
def list_chats(user: dict = Depends(get_current_user)):
    with get_cursor() as cur:
        cur.execute(
            """SELECT c.id, c.task_id, c.last_message_at,
                      u.id AS other_id, u.full_name AS other_name, u.avatar_path AS other_avatar,
                      u.role AS other_role, u.is_verified AS other_verified,
                      lm.body AS last_body, lm.sender_id AS last_sender_id,
                      (SELECT count(*) FROM messages m
                        WHERE m.conversation_id = c.id AND m.sender_id <> %(me)s AND m.read_at IS NULL) AS unread
               FROM conversations c
               JOIN users u ON u.id = CASE WHEN c.user_low = %(me)s THEN c.user_high ELSE c.user_low END
               LEFT JOIN LATERAL (SELECT body, sender_id FROM messages
                                  WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) lm ON TRUE
               WHERE %(me)s IN (c.user_low, c.user_high)
               ORDER BY COALESCE(c.last_message_at, c.created_at) DESC""",
            {"me": user["id"]},
        )
        rows = cur.fetchall()
    for r in rows:
        r["other_online"] = manager.is_online(r["other_id"])
    return rows


@router.post("")
def start_chat(data: StartChatIn, user: dict = Depends(get_current_user)):
    if not chat_service.can_talk(user, data.user_id, data.task_id):
        raise HTTPException(403, "Написать можно только участнику вашей просьбы")
    return chat_service.get_or_create_conversation(user["id"], data.user_id, data.task_id)


@router.get("/{conversation_id}/messages")
def get_messages(
    conversation_id: int,
    before_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
    user: dict = Depends(get_current_user),
):
    chat_service.get_conversation_for(user["id"], conversation_id)
    with get_cursor() as cur:
        cur.execute(
            """SELECT * FROM messages WHERE conversation_id = %s AND (%s::bigint IS NULL OR id < %s)
               ORDER BY id DESC LIMIT %s""",
            (conversation_id, before_id, before_id, limit),
        )
        rows = cur.fetchall()
    rows.reverse()
    return rows


@router.post("/{conversation_id}/messages")
def post_message(conversation_id: int, data: MessageIn, user: dict = Depends(get_current_user)):
    """Запасной вариант отправки, если WebSocket недоступен."""
    return chat_service.send_message(user, conversation_id, data.body)


@router.post("/{conversation_id}/read")
def read_chat(conversation_id: int, user: dict = Depends(get_current_user)):
    return {"marked": chat_service.mark_read(user["id"], conversation_id)}
