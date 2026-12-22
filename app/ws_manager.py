"""Реестр WebSocket-подключений: user_id -> набор открытых вкладок/устройств.

Работает в одном процессе. Для нескольких воркеров/серверов позже нужно
добавить Redis pub/sub (интерфейс send/send_threadsafe останется тем же).
"""
import asyncio
import logging
from collections import defaultdict

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder

log = logging.getLogger("dastyor.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self.active: dict[int, set[WebSocket]] = defaultdict(set)
        self.loop: asyncio.AbstractEventLoop | None = None

    def add(self, user_id: int, ws: WebSocket) -> None:
        self.active[user_id].add(ws)

    def remove(self, user_id: int, ws: WebSocket) -> None:
        conns = self.active.get(user_id)
        if conns is not None:
            conns.discard(ws)
            if not conns:
                self.active.pop(user_id, None)

    def is_online(self, user_id: int) -> bool:
        return bool(self.active.get(user_id))

    def online_count(self) -> int:
        return len(self.active)

    async def send(self, user_id: int, payload: dict) -> bool:
        """Отправить всем устройствам пользователя. True — если хоть одно получило."""
        data = jsonable_encoder(payload)
        delivered = False
        for ws in list(self.active.get(user_id, ())):
            try:
                await ws.send_json(data)
                delivered = True
            except Exception:  # соединение умерло
                self.remove(user_id, ws)
        return delivered

    def send_threadsafe(self, user_id: int, payload: dict) -> None:
        """Можно вызывать из синхронного кода (потоков FastAPI). Не ждёт отправки."""
        if self.loop is None or not self.is_online(user_id):
            return
        asyncio.run_coroutine_threadsafe(self.send(user_id, payload), self.loop)


manager = ConnectionManager()
