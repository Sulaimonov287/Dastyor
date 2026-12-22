"""Тестовые аккаунты и примеры просьб, чтобы сразу потрогать сайт.

    python scripts/seed_demo.py           # создать (повторный запуск ничего не дублирует)
    python scripts/seed_demo.py --delete  # удалить тестовых пользователей и всё, что с ними связано

Пароль у всех тестовых аккаунтов: test1234
"""
import struct
import sys
import uuid
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings  # noqa: E402
from app.db import close_pool, get_cursor, init_pool, init_schema  # noqa: E402
from app.security import hash_password, normalize_phone  # noqa: E402

PASSWORD = "test1234"

USERS = [
    # телефон, роль, имя, проверен, адрес, о себе
    ("+992900000001", "helper", "Фаридун Рахимов", True, "ул. Рудаки 45, кв. 12",
     "Студент ТНУ, 3 курс. Свободен по вечерам и в выходные, есть велосипед."),
    ("+992900000002", "helper", "Мадина Каримова", False, "ул. Айни 8",
     "Учусь в медколледже, могу помочь с лекарствами и давлением."),
    ("+992900000003", "needy", "Бибихон Назарова", True, "ул. Шотемур 17, кв. 3, 2 этаж", None),
    ("+992900000004", "relative", "Рустам Назаров", True, "Москва, ул. Тверская 10", None),
]


def _png(rgb: tuple[int, int, int], w: int = 320, h: int = 200) -> bytes:
    """Однотонная PNG-картинка — заглушка вместо настоящего паспорта."""
    row = b"\x00" + bytes(rgb) * w
    raw = row * h
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)  # noqa: E731
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def _save_doc(rgb) -> str:
    rel = f"passports/{uuid.uuid4().hex}.png"
    path = settings.UPLOAD_DIR / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(_png(rgb))
    return rel


def seed() -> None:
    ids = {}
    with get_cursor() as cur:
        for phone, role, name, verified, address, about in USERS:
            phone = normalize_phone(phone)
            cur.execute("SELECT id FROM users WHERE phone = %s", (phone,))
            row = cur.fetchone()
            if row:
                ids[role if role != "helper" else name] = row["id"]
                continue
            cur.execute(
                """INSERT INTO users (role, full_name, phone, password_hash, city, address, about, birth_date,
                                      passport_number, passport_photo_path, passport_selfie_path, is_verified)
                   VALUES (%s, %s, %s, %s, 'Душанбе', %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                (role, name, phone, hash_password(PASSWORD), address, about,
                 "1950-03-08" if role == "needy" else "2004-05-20",
                 f"А {phone[-7:]}", _save_doc((220, 235, 228)), _save_doc((250, 236, 210)), verified),
            )
            ids[role if role != "helper" else name] = cur.fetchone()["id"]

        helper, needy, relative = ids["Фаридун Рахимов"], ids["needy"], ids["relative"]
        cur.execute("SELECT 1 FROM tasks WHERE author_id IN (%s, %s)", (needy, relative))
        if cur.fetchone():
            return  # примеры уже есть

        # Мама родственника
        cur.execute(
            """INSERT INTO relatives (owner_id, full_name, relation, phone, city, address, notes)
               VALUES (%s, 'Гулчехра Назарова', 'Мама', '+992900000099', 'Душанбе', 'ул. Шотемур 17, кв. 3',
                       'Плохо слышит — звоните в домофон дважды') RETURNING id""", (relative,))
        rel_id = cur.fetchone()["id"]

        # Выполненные просьбы с отзывами — у Фаридуна будет рейтинг
        for title, cat, rating, text in [
            ("Купить хлеб, молоко и фрукты", "shopping", 5, "Пришёл вовремя, очень вежливый. Спасибо, сынок!"),
            ("Настроить WhatsApp на телефоне", "tech", 5, "Всё объяснил и показал, теперь звоню внукам по видео."),
            ("Поменять лампочку в коридоре", "repair", 4, None),
        ]:
            cur.execute(
                """INSERT INTO tasks (author_id, helper_id, category, title, city, address, status, completed_at)
                   VALUES (%s, %s, %s, %s, 'Душанбе', 'ул. Шотемур 17, кв. 3', 'done', now()) RETURNING id""",
                (needy, helper, cat, title))
            tid = cur.fetchone()["id"]
            cur.execute("INSERT INTO reviews (task_id, author_id, helper_id, rating, text) VALUES (%s, %s, %s, %s, %s)",
                        (tid, needy, helper, rating, text))

        # Открытые просьбы — их видят помощники во вкладке «Новые просьбы»
        cur.execute(
            """INSERT INTO tasks (author_id, category, title, description, city, address, contact_phone, reward, payment_method)
               VALUES (%s, 'medicine', 'Купить лекарство от давления', 'Рецепт дам при встрече. Аптека рядом с домом.',
                       'Душанбе', 'ул. Шотемур 17, кв. 3, 2 этаж', '+992900000003', 30, 'cash')""", (needy,))
        cur.execute(
            """INSERT INTO tasks (author_id, relative_id, category, title, description, city, address, contact_phone,
                                  reward, payment_method, scheduled_at)
               VALUES (%s, %s, 'cleaning', 'Помыть окна и полы у мамы', 'Двухкомнатная квартира, всё нужное есть дома.',
                       'Душанбе', 'ул. Шотемур 17, кв. 3', '+992900000099', 120, 'card', now() + interval '2 days')""",
            (relative, rel_id))
        cur.execute(
            """INSERT INTO tasks (author_id, category, title, description, city, address)
               VALUES (%s, 'escort', 'Проводить до поликлиники', 'В четверг к 10:00, поликлиника №3.',
                       'Душанбе', 'ул. Шотемур 17, кв. 3')""", (needy,))


def delete() -> None:
    phones = [normalize_phone(u[0]) for u in USERS]
    with get_cursor() as cur:
        cur.execute("SELECT id FROM users WHERE phone = ANY(%s)", (phones,))
        ids = [r["id"] for r in cur.fetchall()]
        if not ids:
            return
        # платежи и жалобы ссылаются на пользователей без каскада — убираем их сначала
        cur.execute("DELETE FROM payouts WHERE user_id = ANY(%s)", (ids,))
        cur.execute("DELETE FROM payments WHERE payer_id = ANY(%s) OR payee_id = ANY(%s)", (ids, ids))
        cur.execute("DELETE FROM tasks WHERE author_id = ANY(%s)", (ids,))
        cur.execute("DELETE FROM users WHERE id = ANY(%s)", (ids,))
    print(f"Удалено тестовых пользователей: {len(ids)}")


if __name__ == "__main__":
    init_pool()
    init_schema()
    try:
        if "--delete" in sys.argv:
            delete()
        else:
            seed()
            print("Тестовые аккаунты готовы (пароль у всех: test1234):")
            for phone, role, name, *_ in USERS:
                print(f"  {phone}  {role:<9} {name}")
    finally:
        close_pool()
