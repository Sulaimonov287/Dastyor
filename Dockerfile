# Dastyor: один контейнер (React собирается и раздаётся FastAPI)

# ---- 1. сборка фронтенда
FROM node:22-alpine AS web
WORKDIR /web/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# vite кладёт сборку в ../static/dist
RUN mkdir -p /web/static && npm run build

# ---- 2. бэкенд
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UPLOAD_DIR=/data/uploads \
    VAPID_PRIVATE_KEY_FILE=/data/vapid_private.pem \
    VAPID_AUTOGEN=true
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY scripts ./scripts
COPY static ./static
COPY --from=web /web/static/dist ./static/dist
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && mkdir -p /data
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD curl -fs http://127.0.0.1:8000/health || exit 1
ENTRYPOINT ["./docker-entrypoint.sh"]
