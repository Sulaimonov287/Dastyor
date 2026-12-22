-- Схема БД Dastyor. Выполняется при каждом запуске (всё через IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS users (
    id                  BIGSERIAL PRIMARY KEY,
    role                TEXT NOT NULL CHECK (role IN ('helper', 'needy', 'relative', 'admin')),
    full_name           TEXT NOT NULL,
    phone               TEXT NOT NULL UNIQUE,
    email               TEXT,
    password_hash       TEXT NOT NULL,
    birth_date          DATE,
    city                TEXT,
    address             TEXT,
    about               TEXT,
    avatar_path         TEXT,
    passport_number     TEXT,
    passport_photo_path TEXT,
    is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
    is_blocked          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at        TIMESTAMPTZ
);
-- Селфи с паспортом рядом с лицом (добавлено позже — поэтому ALTER)
ALTER TABLE users ADD COLUMN IF NOT EXISTS passport_selfie_path TEXT;
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_city ON users (lower(city));

-- Близкие (родители, бабушки...) родственника, для которых он заказывает помощь
CREATE TABLE IF NOT EXISTS relatives (
    id          BIGSERIAL PRIMARY KEY,
    owner_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    full_name   TEXT NOT NULL,
    relation    TEXT,
    phone       TEXT,
    city        TEXT,
    address     TEXT NOT NULL,
    birth_date  DATE,
    notes       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_relatives_owner ON relatives (owner_id);

-- Просьбы о помощи (задания)
CREATE TABLE IF NOT EXISTS tasks (
    id             BIGSERIAL PRIMARY KEY,
    author_id      BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    relative_id    BIGINT REFERENCES relatives (id) ON DELETE SET NULL,
    helper_id      BIGINT REFERENCES users (id) ON DELETE SET NULL,
    category       TEXT NOT NULL,
    title          TEXT NOT NULL,
    description    TEXT,
    city           TEXT,
    address        TEXT NOT NULL,
    contact_phone  TEXT,
    scheduled_at   TIMESTAMPTZ,
    reward         NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reward >= 0),
    payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'card')),
    status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assigned', 'done', 'cancelled')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_author ON tasks (author_id);
CREATE INDEX IF NOT EXISTS idx_tasks_helper ON tasks (helper_id);

-- Чаты 1-на-1. user_low < user_high, чтобы пара была уникальной
CREATE TABLE IF NOT EXISTS conversations (
    id              BIGSERIAL PRIMARY KEY,
    user_low        BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    user_high       BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    task_id         BIGINT REFERENCES tasks (id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_message_at TIMESTAMPTZ,
    UNIQUE (user_low, user_high),
    CHECK (user_low < user_high)
);

CREATE TABLE IF NOT EXISTS messages (
    id              BIGSERIAL PRIMARY KEY,
    conversation_id BIGINT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    sender_id       BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    body            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages (conversation_id, id DESC);

CREATE TABLE IF NOT EXISTS notifications (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,
    title      TEXT NOT NULL,
    body       TEXT,
    data       JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, id DESC);

-- Подписки браузеров/телефонов на Web Push
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint   TEXT NOT NULL UNIQUE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
    id           BIGSERIAL PRIMARY KEY,
    task_id      BIGINT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    payer_id     BIGINT NOT NULL REFERENCES users (id),
    payee_id     BIGINT NOT NULL REFERENCES users (id),
    amount       NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency     TEXT NOT NULL,
    method       TEXT NOT NULL CHECK (method IN ('cash', 'card')),
    -- pending: создан; paid: заказчик говорит что отдал наличные;
    -- confirmed: деньги получены; failed/cancelled: не прошло
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'confirmed', 'failed', 'cancelled')),
    provider     TEXT,
    provider_ref TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_task ON payments (task_id);

-- Безопасная сделка (escrow). Оплата картой:
--   pending  -> ждём оплату на странице банка
--   held     -> деньги оплачены и ХРАНЯТСЯ НА САЙТЕ, помощник их ещё не получил
--   released -> заказчик подтвердил выполнение, деньги переведены на баланс помощника
--   refunded -> деньги вернули заказчику (отмена просьбы или решение по спору)
--   disputed -> открыта жалоба, деньги заморожены до решения администратора
-- Наличные: paid (заказчик отдал) -> confirmed (помощник подтвердил получение)
ALTER TABLE payments ALTER COLUMN payee_id DROP NOT NULL;  -- при предоплате помощник ещё не известен
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN
    ('pending', 'held', 'released', 'refunded', 'disputed', 'paid', 'confirmed', 'failed', 'cancelled'));
ALTER TABLE payments ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;
UPDATE payments SET status = 'released' WHERE method = 'card' AND status = 'confirmed';  -- старые данные

-- Вывод денег помощником с баланса
CREATE TABLE IF NOT EXISTS payouts (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency    TEXT NOT NULL,
    destination TEXT NOT NULL,             -- номер карты или кошелька, куда перевести
    status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
    admin_note  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payouts_user ON payouts (user_id);

-- Отзывы о помощниках (один отзыв на одну выполненную просьбу)
CREATE TABLE IF NOT EXISTS reviews (
    id         BIGSERIAL PRIMARY KEY,
    task_id    BIGINT NOT NULL UNIQUE REFERENCES tasks (id) ON DELETE CASCADE,
    author_id  BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    helper_id  BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    text       TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reviews_helper ON reviews (helper_id, id DESC);

-- Жалобы / споры. Администратор разбирает, при необходимости передаёт в полицию
CREATE TABLE IF NOT EXISTS complaints (
    id              BIGSERIAL PRIMARY KEY,
    task_id         BIGINT REFERENCES tasks (id) ON DELETE SET NULL,
    author_id       BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    against_user_id BIGINT REFERENCES users (id) ON DELETE SET NULL,
    reason          TEXT NOT NULL CHECK (reason IN ('not_done', 'not_paid', 'fraud', 'behavior', 'damage', 'other')),
    description     TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'police')),
    admin_note      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints (status, id DESC);

-- Журнал видеозвонков
CREATE TABLE IF NOT EXISTS calls (
    id          BIGSERIAL PRIMARY KEY,
    caller_id   BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    callee_id   BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status      TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'active', 'ended', 'missed', 'rejected')),
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    answered_at TIMESTAMPTZ,
    ended_at    TIMESTAMPTZ
);
