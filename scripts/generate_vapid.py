"""Генерирует ключи VAPID для пуш-уведомлений на телефон.

Запуск (из папки dastyor):  python scripts/generate_vapid.py
Создаст vapid_private.pem и напечатает VAPID_PUBLIC_KEY для .env
"""
import base64
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid01

out = Path(__file__).resolve().parent.parent / "vapid_private.pem"
if out.exists():
    raise SystemExit(f"{out} уже существует — удалите его, если хотите новые ключи.")

v = Vapid01()
v.generate_keys()
v.save_key(str(out))
raw = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
public = base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

print(f"Приватный ключ сохранён: {out}")
print("Добавьте в .env:")
print(f"VAPID_PUBLIC_KEY={public}")
print("VAPID_PRIVATE_KEY_FILE=vapid_private.pem")
