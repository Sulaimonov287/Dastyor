"""Единый WebSocket: чат в реальном времени, уведомления и сигнализация видеозвонков (WebRTC).

Подключение: ws(s)://host/ws?token=<JWT>

Клиент -> сервер:
  {"type":"ping"}
  {"type":"chat.send", "conversation_id":1, "body":"...", "client_id":"tmp-1"}
  {"type":"chat.typing", "conversation_id":1}
  {"type":"chat.read", "conversation_id":1}
  {"type":"call.invite", "to":5}
  {"type":"call.accept" | "call.reject" | "call.end", "call_id":7}
  {"type":"call.signal", "call_id":7, "data":{sdp | candidate}}

Сервер -> клиент:
  chat.message, chat.typing, chat.read, notification,
  call.ringing, call.incoming, call.accepted, call.rejected, call.busy,
  call.unavailable, call.ended, call.handled, call.signal, presence, error
"""
import asyncio
import logging

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool

from ..db import get_cursor
from ..deps import load_user
from ..security import decode_token
from ..services import chat as chat_service
from ..services.notify import notify
from ..ws_manager import manager

router = APIRouter()
log = logging.getLogger("dastyor.ws")

RING_TIMEOUT_SEC = 45
# call_id -> {"caller": id, "callee": id, "status": "ringing"|"active"}
calls: dict[int, dict] = {}


def _db(sql: str, params: tuple) -> dict | None:
    with get_cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchone() if cur.description else None


def _user_busy(user_id: int) -> bool:
    return any(user_id in (c["caller"], c["callee"]) for c in calls.values())


def _peer(call: dict, user_id: int) -> int:
    return call["callee"] if call["caller"] == user_id else call["caller"]


async def _finish_call(call_id: int, status: str, reason: str, by: int | None = None) -> None:
    call = calls.pop(call_id, None)
    if call is None:
        return
    await run_in_threadpool(_db, "UPDATE calls SET status = %s, ended_at = now() WHERE id = %s", (status, call_id))
    for uid in (call["caller"], call["callee"]):
        if uid != by:
            await manager.send(uid, {"type": "call.ended", "call_id": call_id, "reason": reason})
    if status == "missed":
        caller = await run_in_threadpool(load_user, call["caller"])
        await run_in_threadpool(notify, call["callee"], "call.missed", "Пропущенный видеозвонок",
                                f"Вам звонил(а) {caller['full_name']}", {"from_user_id": call["caller"]})


async def _ring_timeout(call_id: int) -> None:
    await asyncio.sleep(RING_TIMEOUT_SEC)
    call = calls.get(call_id)
    if call and call["status"] == "ringing":
        await _finish_call(call_id, "missed", "timeout")


async def _handle(user: dict, msg: dict, ws: WebSocket) -> None:
    kind = msg.get("type")
    me = user["id"]

    if kind == "ping":
        await ws.send_json({"type": "pong"})

    elif kind == "chat.send":
        await run_in_threadpool(chat_service.send_message, user, int(msg["conversation_id"]),
                                str(msg.get("body", "")), msg.get("client_id"))

    elif kind == "chat.typing":
        conv = await run_in_threadpool(chat_service.get_conversation_for, me, int(msg["conversation_id"]))
        await manager.send(chat_service.other_participant(conv, me),
                           {"type": "chat.typing", "conversation_id": conv["id"], "user_id": me})

    elif kind == "chat.read":
        await run_in_threadpool(chat_service.mark_read, me, int(msg["conversation_id"]))

    elif kind == "call.invite":
        to = int(msg["to"])
        if not await run_in_threadpool(chat_service.can_talk, user, to, None):
            await ws.send_json({"type": "error", "message": "Позвонить можно только участнику вашей просьбы"})
            return
        if _user_busy(me) or _user_busy(to):
            await ws.send_json({"type": "call.busy", "to": to})
            return
        row = await run_in_threadpool(_db, "INSERT INTO calls (caller_id, callee_id) VALUES (%s, %s) RETURNING id", (me, to))
        call_id = row["id"]
        if not manager.is_online(to):
            await run_in_threadpool(_db, "UPDATE calls SET status='missed', ended_at=now() WHERE id=%s", (call_id,))
            await run_in_threadpool(notify, to, "call.missed", "Пропущенный видеозвонок",
                                    f"Вам звонил(а) {user['full_name']}. Откройте Dastyor, чтобы перезвонить.",
                                    {"from_user_id": me})
            await ws.send_json({"type": "call.unavailable", "to": to})
            return
        calls[call_id] = {"caller": me, "callee": to, "status": "ringing"}
        await ws.send_json({"type": "call.ringing", "call_id": call_id, "to": to})
        await manager.send(to, {"type": "call.incoming", "call_id": call_id,
                                "from": {"id": me, "full_name": user["full_name"], "avatar_path": user["avatar_path"]}})
        asyncio.create_task(_ring_timeout(call_id))

    elif kind in ("call.accept", "call.reject", "call.end", "call.signal"):
        call_id = int(msg["call_id"])
        call = calls.get(call_id)
        if call is None or me not in (call["caller"], call["callee"]):
            await ws.send_json({"type": "call.ended", "call_id": call_id, "reason": "gone"})
            return
        peer = _peer(call, me)

        if kind == "call.accept" and me == call["callee"] and call["status"] == "ringing":
            call["status"] = "active"
            await run_in_threadpool(_db, "UPDATE calls SET status='active', answered_at=now() WHERE id=%s", (call_id,))
            await manager.send(peer, {"type": "call.accepted", "call_id": call_id})
            await manager.send(me, {"type": "call.handled", "call_id": call_id})  # другие устройства перестают звонить
        elif kind == "call.reject" and me == call["callee"]:
            calls.pop(call_id, None)
            await run_in_threadpool(_db, "UPDATE calls SET status='rejected', ended_at=now() WHERE id=%s", (call_id,))
            await manager.send(peer, {"type": "call.rejected", "call_id": call_id})
            await manager.send(me, {"type": "call.handled", "call_id": call_id})
        elif kind == "call.end":
            status = "ended" if call["status"] == "active" else "missed"
            await _finish_call(call_id, status, "hangup", by=me)
        elif kind == "call.signal":
            await manager.send(peer, {"type": "call.signal", "call_id": call_id, "data": msg.get("data")})

    else:
        await ws.send_json({"type": "error", "message": f"Неизвестный тип: {kind}"})


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str = ""):
    user_id = decode_token(token)
    user = await run_in_threadpool(load_user, user_id) if user_id else None
    if user is None or user["is_blocked"]:
        await ws.close(code=4401)
        return

    await ws.accept()
    was_online = manager.is_online(user_id)
    manager.add(user_id, ws)
    await run_in_threadpool(_db, "UPDATE users SET last_seen_at = now() WHERE id = %s", (user_id,))
    if not was_online:
        await _broadcast_presence(user_id, True)
    try:
        while True:
            msg = await ws.receive_json()
            try:
                await _handle(user, msg, ws)
            except HTTPException as exc:
                await ws.send_json({"type": "error", "message": exc.detail})
            except (KeyError, ValueError, TypeError):
                await ws.send_json({"type": "error", "message": "Неверный формат сообщения"})
    except WebSocketDisconnect:
        pass
    except Exception:
        log.exception("Ошибка WebSocket (user=%s)", user_id)
    finally:
        manager.remove(user_id, ws)
        if not manager.is_online(user_id):
            for call_id, call in list(calls.items()):
                if user_id in (call["caller"], call["callee"]):
                    await _finish_call(call_id, "ended" if call["status"] == "active" else "missed", "disconnect", by=user_id)
            await run_in_threadpool(_db, "UPDATE users SET last_seen_at = now() WHERE id = %s", (user_id,))
            await _broadcast_presence(user_id, False)


async def _broadcast_presence(user_id: int, online: bool) -> None:
    """Сообщить собеседникам, что пользователь в сети / вышел."""
    def partners() -> list[int]:
        with get_cursor() as cur:
            cur.execute(
                """SELECT CASE WHEN user_low = %(u)s THEN user_high ELSE user_low END AS pid
                   FROM conversations WHERE %(u)s IN (user_low, user_high)""",
                {"u": user_id},
            )
            return [r["pid"] for r in cur.fetchall()]

    for pid in await run_in_threadpool(partners):
        if manager.is_online(pid):
            await manager.send(pid, {"type": "presence", "user_id": user_id, "online": online})
