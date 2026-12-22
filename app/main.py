import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .db import close_pool, get_cursor, init_pool, init_schema
from .deps import get_current_user
from .routers import admin, auth, chats, complaints, notifications, payments, reviews, tasks, users, ws
from .security import hash_password, normalize_phone
from .storage import ensure_dirs
from .ws_manager import manager

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("dastyor")


def ensure_super_admin() -> None:
    phone = normalize_phone(settings.ADMIN_PHONE)
    with get_cursor() as cur:
        cur.execute("SELECT 1 FROM users WHERE phone = %s", (phone,))
        if cur.fetchone() is None:
            cur.execute(
                """INSERT INTO users (role, full_name, phone, password_hash, city, is_verified)
                   VALUES ('admin', %s, %s, %s, 'Душанбе', TRUE)""",
                (settings.ADMIN_NAME, phone, hash_password(settings.ADMIN_PASSWORD)),
            )
            log.info("Создан супер-админ: %s", phone)


@asynccontextmanager
async def lifespan(_: FastAPI):
    manager.loop = asyncio.get_running_loop()
    ensure_dirs()
    init_pool()
    init_schema()
    ensure_super_admin()
    settings.ensure_vapid()
    if not settings.push_enabled:
        log.warning("Web Push выключен: запустите scripts/generate_vapid.py и заполните VAPID_* в .env")
    yield
    close_pool()


app = FastAPI(title="Dastyor API", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def redirect_alias_hosts(request, call_next):
    """dastroy.unity.tj и другие запасные адреса -> основной адрес сайта."""
    host = (request.headers.get("host") or "").split(":")[0].lower()
    if host in settings.REDIRECT_HOSTS:
        url = settings.PUBLIC_BASE_URL + request.url.path + (f"?{request.url.query}" if request.url.query else "")
        return RedirectResponse(url, status_code=301)
    return await call_next(request)

for r in (auth.router, users.router, tasks.router, reviews.router, chats.router, notifications.router,
          payments.router, complaints.router, admin.router, ws.router):
    app.include_router(r)

app.mount("/static", StaticFiles(directory=settings.STATIC_DIR), name="static")
ensure_dirs()
app.mount("/media/avatars", StaticFiles(directory=settings.UPLOAD_DIR / "avatars"), name="avatars")


@app.get("/health", include_in_schema=False)
def health():
    """Проверка для сервера/мониторинга: приложение и база отвечают."""
    with get_cursor() as cur:
        cur.execute("SELECT 1")
    return {"status": "ok"}


@app.get("/api/calls/config", tags=["calls"])
def calls_config(_: dict = Depends(get_current_user)):
    return {"ice_servers": settings.ice_servers()}


@app.get("/api/public/stats", tags=["public"])
def public_stats():
    with get_cursor() as cur:
        cur.execute(
            """SELECT (SELECT count(*) FROM users WHERE role = 'helper' AND NOT is_blocked) AS helpers,
                      (SELECT count(*) FROM tasks WHERE status = 'done') AS done,
                      (SELECT count(DISTINCT lower(city)) FROM users WHERE city IS NOT NULL) AS cities"""
        )
        return cur.fetchone()


@app.get("/api/meta", tags=["public"])
def meta():
    return {"currency": settings.CURRENCY, "payment_provider": settings.PAYMENT_PROVIDER,
            "require_verified_helpers": settings.REQUIRE_VERIFIED_HELPERS,
            "docs_required_roles": list(auth.DOCS_REQUIRED_ROLES),
            "emergency": {"police": "102", "unified": "112", "ambulance": "103"}}


# ---------- Фронтенд (React, собирается в static/dist командой `npm run build` в frontend/) ----------

DIST_DIR = settings.STATIC_DIR / "dist"
(DIST_DIR / "assets").mkdir(parents=True, exist_ok=True)
# Файлы сборки с хэшем в имени — можно кэшировать надолго
app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"), name="assets")


def _spa():
    index = DIST_DIR / "index.html"
    if not index.exists():
        raise HTTPException(503, "Фронтенд не собран: выполните `npm install && npm run build` в папке frontend")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})


@app.get("/", include_in_schema=False)
@app.get("/login", include_in_schema=False)
@app.get("/register", include_in_schema=False)
@app.get("/app", include_in_schema=False)
@app.get("/app/{rest:path}", include_in_schema=False)
@app.get("/admin", include_in_schema=False)
@app.get("/admin/{rest:path}", include_in_schema=False)
@app.get("/pay/mock/{payment_id}", include_in_schema=False)
def spa_page():
    return _spa()


@app.get("/sw.js", include_in_schema=False)
def service_worker():
    # Service worker должен лежать в корне, чтобы получать push для всего сайта
    return FileResponse(settings.STATIC_DIR / "sw.js", media_type="application/javascript",
                        headers={"Cache-Control": "no-cache"})


@app.get("/manifest.webmanifest", include_in_schema=False)
def manifest():
    return FileResponse(settings.STATIC_DIR / "manifest.webmanifest", media_type="application/manifest+json")
