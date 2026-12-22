"""Сохранение загруженных фото.

avatars/   — публичные (раздаются по /media/avatars/...)
passports/ — приватные, отдаются только супер-админу через API
"""
import uuid

from fastapi import HTTPException, UploadFile

from .config import settings

PUBLIC_SUBDIRS = {"avatars"}
PRIVATE_SUBDIRS = {"passports"}

# Проверяем реальное содержимое файла, а не только то, что прислал браузер
_SIGNATURES = {
    b"\xff\xd8\xff": ".jpg",
    b"\x89PNG\r\n\x1a\n": ".png",
}


def _detect_ext(head: bytes) -> str | None:
    for sig, ext in _SIGNATURES.items():
        if head.startswith(sig):
            return ext
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return ".webp"
    return None


def ensure_dirs() -> None:
    for sub in PUBLIC_SUBDIRS | PRIVATE_SUBDIRS:
        (settings.UPLOAD_DIR / sub).mkdir(parents=True, exist_ok=True)


def save_image(upload: UploadFile, subdir: str) -> str:
    """Сохраняет картинку, возвращает относительный путь 'subdir/uuid.ext'."""
    assert subdir in PUBLIC_SUBDIRS | PRIVATE_SUBDIRS
    limit = settings.MAX_UPLOAD_MB * 1024 * 1024
    data = upload.file.read(limit + 1)
    if not data:
        raise HTTPException(400, "Файл пустой")
    if len(data) > limit:
        raise HTTPException(413, f"Фото слишком большое (максимум {settings.MAX_UPLOAD_MB} МБ)")
    ext = _detect_ext(data[:16])
    if ext is None:
        raise HTTPException(400, "Нужна фотография в формате JPG, PNG или WEBP")
    rel = f"{subdir}/{uuid.uuid4().hex}{ext}"
    (settings.UPLOAD_DIR / rel).write_bytes(data)
    return rel


def delete_file(rel_path: str | None) -> None:
    if not rel_path:
        return
    path = (settings.UPLOAD_DIR / rel_path).resolve()
    if settings.UPLOAD_DIR.resolve() in path.parents and path.exists():
        path.unlink()


def absolute(rel_path: str):
    path = (settings.UPLOAD_DIR / rel_path).resolve()
    if settings.UPLOAD_DIR.resolve() not in path.parents:
        raise HTTPException(404, "Файл не найден")
    return path


def public_url(rel_path: str | None) -> str | None:
    return f"/media/{rel_path}" if rel_path else None
