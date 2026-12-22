"""Рейтинг и уровень помощника: по числу выполненных просьб и средней оценке."""

# (ключ, название, минимум выполненных просьб, минимальная средняя оценка)
LEVELS = [
    ("top", "Лучший помощник", 25, 4.8),
    ("expert", "Опытный помощник", 10, 4.5),
    ("trusted", "Надёжный помощник", 3, 4.0),
]
NEWBIE = ("newbie", "Новичок")


def helper_level(done: int, rating: float | None) -> dict:
    for key, title, min_done, min_rating in LEVELS:
        if done >= min_done and rating is not None and float(rating) >= min_rating:
            return {"key": key, "title": title}
    return {"key": NEWBIE[0], "title": NEWBIE[1]}


def stats_sql(user_col: str) -> str:
    """SQL-колонки со статистикой помощника, id которого лежит в user_col."""
    return f"""
        (SELECT count(*) FROM tasks x WHERE x.helper_id = {user_col} AND x.status = 'done') AS done_count,
        (SELECT round(avg(r.rating)::numeric, 1) FROM reviews r WHERE r.helper_id = {user_col}) AS rating,
        (SELECT count(*) FROM reviews r WHERE r.helper_id = {user_col}) AS reviews_count"""


def with_level(row: dict, prefix: str = "") -> dict:
    """Добавляет к строке поле <prefix>level по <prefix>done_count и <prefix>rating."""
    row[f"{prefix}level"] = helper_level(row.get(f"{prefix}done_count") or 0, row.get(f"{prefix}rating"))
    return row
