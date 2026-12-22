"""Слой работы с PostgreSQL через psycopg2.

- ThreadedConnectionPool: соединения переиспользуются между запросами.
- Семафор не даёт пулу «закончиться» под нагрузкой: лишние потоки ждут
  свободное соединение, а не падают с PoolError.
- Битые соединения (рестарт БД) закрываются и заменяются новыми.
"""
import threading
from contextlib import contextmanager
from typing import Iterator

import psycopg2
import psycopg2.extras
import psycopg2.pool

from .config import BASE_DIR, settings

_pool: psycopg2.pool.ThreadedConnectionPool | None = None
_slots: threading.BoundedSemaphore | None = None

Json = psycopg2.extras.Json


def init_pool() -> None:
    global _pool, _slots
    _pool = psycopg2.pool.ThreadedConnectionPool(
        settings.DB_POOL_MIN,
        settings.DB_POOL_MAX,
        dsn=settings.DATABASE_URL,
        cursor_factory=psycopg2.extras.RealDictCursor,
    )
    _slots = threading.BoundedSemaphore(settings.DB_POOL_MAX)


def close_pool() -> None:
    if _pool is not None:
        _pool.closeall()


@contextmanager
def get_cursor() -> Iterator[psycopg2.extras.RealDictCursor]:
    """Курсор в транзакции: commit при успехе, rollback при ошибке."""
    assert _pool is not None and _slots is not None, "Пул БД не инициализирован"
    _slots.acquire()
    conn = None
    broken = False
    try:
        conn = _pool.getconn()
        try:
            with conn.cursor() as cur:
                yield cur
            conn.commit()
        except (psycopg2.OperationalError, psycopg2.InterfaceError):
            broken = True
            raise
        except Exception:
            conn.rollback()
            raise
    finally:
        if conn is not None:
            _pool.putconn(conn, close=broken or bool(conn.closed))
        _slots.release()


def init_schema() -> None:
    sql = (BASE_DIR / "app" / "schema.sql").read_text(encoding="utf-8")
    with get_cursor() as cur:
        cur.execute(sql)
