#!/bin/sh
set -e

# Тестовые аккаунты (пароль test1234) — только если SEED_DEMO=true
if [ "${SEED_DEMO:-false}" = "true" ]; then
  python scripts/seed_demo.py || echo "seed_demo: пропущено"
fi

# Один воркер: реестр WebSocket хранится в памяти процесса
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="*"
