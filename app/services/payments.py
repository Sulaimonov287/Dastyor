"""Платёжные провайдеры (приём оплаты картой и возвраты).

Сейчас подключён только тестовый провайдер `mock` (реальных денег нет).
Чтобы подключить настоящий эквайринг (банк / платёжный сервис), создайте класс
с методами create_checkout() и refund() и обработайте его вебхук в routers/payments.py.
Деньги принимаются на счёт платформы и хранятся там до подтверждения выполнения
(безопасная сделка) — это нужно согласовать с банком при подключении.
"""
from ..config import settings


class MockCardProvider:
    name = "mock"

    def create_checkout(self, payment: dict) -> dict:
        return {
            "provider_ref": f"mock-{payment['id']}",
            "redirect_url": f"{settings.PUBLIC_BASE_URL}/pay/mock/{payment['id']}",
        }

    def refund(self, payment: dict) -> None:
        """В тестовом режиме возврат происходит мгновенно и без денег."""


_PROVIDERS = {"mock": MockCardProvider}


def get_provider():
    cls = _PROVIDERS.get(settings.PAYMENT_PROVIDER)
    if cls is None:
        raise RuntimeError(f"Неизвестный PAYMENT_PROVIDER: {settings.PAYMENT_PROVIDER}")
    return cls()
