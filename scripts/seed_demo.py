"""Тестовые аккаунты и готовые ситуации, чтобы проверить все функции сайта.

    python scripts/seed_demo.py           # создать (повторный запуск ничего не дублирует)
    python scripts/seed_demo.py --delete  # удалить тестовых пользователей и всё, что с ними связано

Пароль у всех тестовых аккаунтов: test1234
"""
import json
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
CUR = settings.CURRENCY

# телефон, роль, имя, проверен, город, адрес, о себе
USERS = [
    ("+992900000001", "helper", "Фаридун Рахимов", True, "Душанбе", "ул. Рудаки 45, кв. 12",
     "Студент ТНУ, 3 курс. Свободен по вечерам и в выходные, есть велосипед."),
    ("+992900000002", "helper", "Мадина Каримова", False, "Душанбе", "ул. Айни 8",
     "Учусь в медколледже, могу помочь с лекарствами и давлением."),
    ("+992900000003", "needy", "Бибихон Назарова", True, "Душанбе", "ул. Шотемур 17, кв. 3, 2 этаж", None),
    ("+992900000004", "relative", "Рустам Назаров", True, "Душанбе", "Москва, ул. Тверская 10", None),
    ("+992900000005", "helper", "Зарина Юсупова", True, "Душанбе", "пр. Исмоили Сомони 22",
     "Медсестра, 2 года помогаю пожилым соседям. Могу измерить давление, сделать укол."),
    ("+992900000006", "helper", "Далер Шарипов", True, "Душанбе", "ул. Бохтар 5",
     "Мастер на все руки: сантехника, электрика, мебель. Свой инструмент."),
    ("+992900000007", "helper", "Сомон Ахмедов", False, "Худжанд", "ул. Ленина 101",
     "Школьник, 11 класс. Хочу помогать бабушкам и дедушкам после уроков."),
    ("+992900000008", "needy", "Мавлуда Саидова", True, "Худжанд", "мкр. 20, дом 7, кв. 41", None),
    ("+992900000009", "needy", "Акбар Джураев", True, "Душанбе", "ул. Фирдавси 63, кв. 8", None),
    ("+992900000010", "relative", "Нигина Рахмонова", True, "Душанбе", "Германия, Берлин", None),
]

HISTORY = [  # примеры выполненных просьб для рейтинга помощников
    ("Купить продукты на неделю", "shopping"), ("Купить лекарства по рецепту", "medicine"),
    ("Помыть окна", "cleaning"), ("Проводить в поликлинику", "escort"), ("Настроить телевизор", "tech"),
    ("Починить розетку", "repair"), ("Вынести старую мебель", "other"), ("Сходить на почту за пенсией", "escort"),
]
REVIEW_TEXTS = ["Всё сделал быстро и аккуратно!", "Очень вежливый, рекомендую.", "Спасибо большое, выручил.",
                None, "Пришла вовремя, всё объяснила.", "Золотые руки!", None]


def _png(rgb, w=320, h=200) -> bytes:
    """Однотонная PNG-картинка — заглушка вместо настоящего паспорта."""
    raw = (b"\x00" + bytes(rgb) * w) * h
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)  # noqa: E731
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def _save_doc(rgb) -> str:
    rel = f"passports/{uuid.uuid4().hex}.png"
    path = settings.UPLOAD_DIR / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(_png(rgb))
    return rel


class Seeder:
    def __init__(self, cur):
        self.cur = cur
        self.id = {}  # телефон -> id

    def users(self):
        for phone, role, name, verified, city, address, about in USERS:
            phone = normalize_phone(phone)
            self.cur.execute("SELECT id FROM users WHERE phone = %s", (phone,))
            row = self.cur.fetchone()
            if not row:
                self.cur.execute(
                    """INSERT INTO users (role, full_name, phone, password_hash, city, address, about, birth_date,
                                          passport_number, passport_photo_path, passport_selfie_path, is_verified)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                    (role, name, phone, hash_password(PASSWORD), city, address, about,
                     "1948-03-08" if role == "needy" else "2004-05-20", f"А {phone[-7:]}",
                     _save_doc((220, 235, 228)), _save_doc((250, 236, 210)), verified))
                row = self.cur.fetchone()
            self.id[phone[-2:]] = row["id"]  # короткий ключ: "01".."10"

    def u(self, n: int) -> int:
        return self.id[f"{n:02d}"]

    def has_tasks(self, n: int) -> bool:
        self.cur.execute("SELECT 1 FROM tasks WHERE author_id = %s LIMIT 1", (self.u(n),))
        return self.cur.fetchone() is not None

    def task(self, author, title, category, *, helper=None, status="open", city="Душанбе", address="ул. Шотемур 17, кв. 3",
             desc=None, reward=0, method="cash", relative=None, phone=None, days_ago=0, when=None):
        self.cur.execute(
            """INSERT INTO tasks (author_id, relative_id, helper_id, category, title, description, city, address,
                                  contact_phone, reward, payment_method, status, scheduled_at, created_at, updated_at, completed_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                       now() - make_interval(days => %s), now() - make_interval(days => %s),
                       CASE WHEN %s = 'done' THEN now() - make_interval(days => %s) END) RETURNING id""",
            (self.u(author), relative, helper and self.u(helper), category, title, desc, city, address, phone,
             reward, method, status, when, days_ago + 1, days_ago, status, days_ago))
        return self.cur.fetchone()["id"]

    def pay(self, task_id, payer, payee, amount, method, status, provider=None):
        self.cur.execute(
            """INSERT INTO payments (task_id, payer_id, payee_id, amount, currency, method, status, provider, released_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CASE WHEN %s = 'released' THEN now() END) RETURNING id""",
            (task_id, self.u(payer), payee and self.u(payee), amount, CUR, method, status,
             provider or ("mock" if method == "card" else None), status))
        return self.cur.fetchone()["id"]

    def review(self, task_id, author, helper, rating, text=None):
        self.cur.execute("INSERT INTO reviews (task_id, author_id, helper_id, rating, text) VALUES (%s, %s, %s, %s, %s)",
                         (task_id, self.u(author), self.u(helper), rating, text))

    def chat(self, a, b, task_id, messages):
        lo, hi = sorted((self.u(a), self.u(b)))
        self.cur.execute(
            """INSERT INTO conversations (user_low, user_high, task_id, last_message_at) VALUES (%s, %s, %s, now())
               ON CONFLICT DO NOTHING RETURNING id""", (lo, hi, task_id))
        row = self.cur.fetchone()
        if not row:
            self.cur.execute("SELECT id FROM conversations WHERE user_low = %s AND user_high = %s", (lo, hi))
            row = self.cur.fetchone()
        n = len(messages)
        for i, (sender, body) in enumerate(messages):
            self.cur.execute(
                """INSERT INTO messages (conversation_id, sender_id, body, created_at, read_at)
                   VALUES (%s, %s, %s, now() - make_interval(mins => %s), CASE WHEN %s THEN now() END)""",
                (row["id"], self.u(sender), body, (n - i) * 7, i < n - 1))

    def note(self, user, kind, title, body, **data):
        self.cur.execute("INSERT INTO notifications (user_id, kind, title, body, data) VALUES (%s, %s, %s, %s, %s)",
                         (self.u(user), kind, title, body, json.dumps(data)))

    def history(self, helper, count, ratings, authors, start_day=5):
        """Выполненные просьбы с отзывами — из них складывается рейтинг и уровень помощника."""
        for i in range(count):
            title, cat = HISTORY[i % len(HISTORY)]
            author = authors[i % len(authors)]
            tid = self.task(author, title, cat, helper=helper, status="done", days_ago=start_day + i * 3)
            self.review(tid, author, helper, ratings[i % len(ratings)], REVIEW_TEXTS[i % len(REVIEW_TEXTS)])
            yield tid

    # ---------- базовый набор ----------
    def base(self):
        if self.has_tasks(3) or self.has_tasks(4):
            return
        cur = self.cur
        cur.execute(
            """INSERT INTO relatives (owner_id, full_name, relation, phone, city, address, notes)
               VALUES (%s, 'Гулчехра Назарова', 'Мама', '+992900000099', 'Душанбе', 'ул. Шотемур 17, кв. 3',
                       'Плохо слышит — звоните в домофон дважды') RETURNING id""", (self.u(4),))
        rel = cur.fetchone()["id"]
        for (title, cat), rating, text in zip(
                [("Купить хлеб, молоко и фрукты", "shopping"), ("Настроить WhatsApp на телефоне", "tech"), ("Поменять лампочку в коридоре", "repair")],
                [5, 5, 4], ["Пришёл вовремя, очень вежливый. Спасибо, сынок!", "Всё объяснил и показал, теперь звоню внукам по видео.", None]):
            self.review(self.task(3, title, cat, helper=1, status="done", days_ago=10), 3, 1, rating, text)
        self.task(3, "Купить лекарство от давления", "medicine", desc="Рецепт дам при встрече. Аптека рядом с домом.",
                  address="ул. Шотемур 17, кв. 3, 2 этаж", phone="+992900000003", reward=30)
        self.task(4, "Помыть окна и полы у мамы", "cleaning", desc="Двухкомнатная квартира, всё нужное есть дома.",
                  relative=rel, phone="+992900000099", reward=120, method="card")
        self.task(3, "Проводить до поликлиники", "escort", desc="В четверг к 10:00, поликлиника №3.")

    # ---------- расширенный набор: все функции ----------
    def extra(self):
        if self.has_tasks(8):
            return
        cur = self.cur

        # Рейтинги: Далер — «Лучший», Зарина — «Опытный»
        daler_done = list(self.history(6, 26, [5, 5, 5, 5, 5, 4, 5], [3, 9, 8, 10]))
        list(self.history(5, 11, [5, 5, 4, 5], [9, 3, 10], start_day=4))
        # Кошелёк Далера: 8 оплат картой уже переданы ему, одна заявка на вывод ждёт админа, одна выплачена
        by_id = {v: int(k) for k, v in self.id.items()}
        for tid in daler_done[:8]:
            cur.execute("SELECT author_id FROM tasks WHERE id = %s", (tid,))
            self.pay(tid, by_id[cur.fetchone()["author_id"]], 6, 50, "card", "released")
        cur.execute("INSERT INTO payouts (user_id, amount, currency, destination, status, processed_at) VALUES (%s, 100, %s, '4444 **** **** 1234', 'paid', now())", (self.u(6), CUR))
        cur.execute("INSERT INTO payouts (user_id, amount, currency, destination) VALUES (%s, 200, %s, 'Алиф Моби +992900000006')", (self.u(6), CUR))

        # 1. Деньги в сейфе: Бибихон -> Фаридун, работа идёт, есть переписка
        t1 = self.task(3, "Принести 5 бутылок воды и мешок картошки", "shopping", helper=1, status="assigned",
                       desc="Тяжело носить, 2 этаж без лифта.", reward=40, method="card", phone="+992900000003")
        self.pay(t1, 3, 1, 40, "card", "held")
        self.chat(3, 1, t1, [(1, "Здравствуйте, Бибихон-апа! Я взял вашу просьбу. Удобно сегодня в 17:00?"),
                             (3, "Здравствуй, сынок. Да, удобно, жду."),
                             (1, "Воду какую брать — газированную или обычную?"),
                             (3, "Обычную, без газа. Спасибо тебе!")])
        self.note(1, "payment.held", "Оплата гарантирована", f"40 {CUR} уже на сайте за «Принести 5 бутылок воды»", task_id=t1)

        # 2. Работа выполнена, деньги ещё в сейфе: Акбар должен подтвердить и оставить отзыв
        t2 = self.task(9, "Помочь донести сумки с рынка", "shopping", helper=5, status="done", reward=80, method="card",
                       address="ул. Фирдавси 63, кв. 8", phone="+992900000009")
        self.pay(t2, 9, 5, 80, "card", "held")
        self.chat(9, 5, t2, [(5, "Акбар-ака, всё донесла, сумки у двери."), (9, "Рахмат, доченька!")])
        self.note(9, "task.done", "Просьба выполнена", "Зарина Юсупова отметила «Помочь донести сумки с рынка» как выполненную. Подтвердите, чтобы перевести деньги.", task_id=t2)

        # 3. Спор: Мавлуда пожаловалась на Далера, деньги заморожены
        t3 = self.task(8, "Починить кран на кухне", "repair", helper=6, status="assigned", city="Худжанд",
                       address="мкр. 20, дом 7, кв. 41", reward=100, method="card", phone="+992900000008")
        self.pay(t3, 8, 6, 100, "card", "disputed")
        cur.execute(
            """INSERT INTO complaints (task_id, author_id, against_user_id, reason, description)
               VALUES (%s, %s, %s, 'not_done', 'Мастер пришёл, разобрал кран и ушёл за деталью. Уже третий день не отвечает на звонки, а вода капает.')""",
            (t3, self.u(8), self.u(6)))
        self.note(6, "payment.disputed", "Открыт спор", "Деньги за «Починить кран на кухне» заморожены до решения администратора", task_id=t3)

        # 4. Наличные: Нигина отдала деньги, Зарина должна подтвердить получение
        cur.execute(
            """INSERT INTO relatives (owner_id, full_name, relation, phone, city, address, birth_date, notes)
               VALUES (%s, 'Абдулло Рахмонов', 'Папа', '+992900000098', 'Душанбе', 'ул. Карамова 12, кв. 5', '1946-11-02',
                       'Диабет. Ключ у соседки из кв. 6.') RETURNING id""", (self.u(10),))
        dad = cur.fetchone()["id"]
        t4 = self.task(10, "Сходить в аптеку для папы", "medicine", helper=5, status="done", relative=dad,
                       address="ул. Карамова 12, кв. 5", reward=50, phone="+992900000098", days_ago=1)
        self.pay(t4, 10, 5, 50, "cash", "paid")
        self.note(5, "payment.cash", "Оплата наличными", f"Нигина Рахмонова отметила, что передала 50 {CUR}. Подтвердите получение.", task_id=t4)

        # 5. Предоплата на открытой просьбе: деньги уже в сейфе, помощник ещё не выбран
        t5 = self.task(10, "Убрать квартиру к празднику", "cleaning", relative=dad, address="ул. Карамова 12, кв. 5",
                       desc="Генеральная уборка: окна, полы, кухня. Папе тяжело самому.", reward=150, method="card",
                       phone="+992900000098", when="2026-12-30 10:00+05")
        self.pay(t5, 10, None, 150, "card", "held")

        # 6. Открытые просьбы в Худжанде (там помощник Сомон)
        self.task(8, "Помочь настроить телефон", "tech", city="Худжанд", address="мкр. 20, дом 7, кв. 41",
                  desc="Хочу видеть внуков в Telegram. Телефон новый, ничего не понимаю.")
        self.task(8, "Сходить за хлебом и молоком", "shopping", city="Худжанд", address="мкр. 20, дом 7, кв. 41", reward=20)
        self.task(9, "Отвезти на рынок и обратно", "escort", address="ул. Фирдавси 63, кв. 8", reward=60,
                  desc="Нужна машина или такси за мой счёт, помочь с сумками.")

        # Уведомления, чтобы было что открыть
        self.note(3, "task.taken", "Помощник найден", "Фаридун Рахимов взял вашу просьбу «Принести 5 бутылок воды»", task_id=t1)
        self.note(10, "task.done", "Просьба выполнена", "Зарина Юсупова сходила в аптеку для папы", task_id=t4)
        self.note(6, "payout.paid", "Деньги отправлены", f"100 {CUR} переведены на вашу карту")


def seed() -> None:
    with get_cursor() as cur:
        s = Seeder(cur)
        s.users()
        s.base()
        s.extra()


def delete() -> None:
    phones = [normalize_phone(u[0]) for u in USERS]
    with get_cursor() as cur:
        cur.execute("SELECT id FROM users WHERE phone = ANY(%s)", (phones,))
        ids = [r["id"] for r in cur.fetchall()]
        if not ids:
            return
        # платежи ссылаются на пользователей без каскада — убираем их сначала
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
