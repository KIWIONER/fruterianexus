from datetime import datetime, timedelta, timezone
from typing import Callable
from zoneinfo import ZoneInfo
from pydantic import BaseModel, Field, ConfigDict

MADRID_TZ = ZoneInfo("Europe/Madrid")


class CartCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cart_id: str
    customer_id: str
    marketing_opt_in: bool
    last_activity_at: datetime
    is_paid: bool = False
    items_summary: str = Field(min_length=1)


class ReminderLogEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cart_id: str
    customer_id: str
    kind: str
    sent_at: datetime


class AutomationWorker:
    """
    Worker idempotente de seguimiento automático (carritos abandonados y reposición semanal).
    Invariantes:
    1. Respeta estrictamente GDPR/LSSI (`marketing_opt_in == True`).
    2. Solo envía dentro de horario comercial (09:00–20:30 Europe/Madrid).
    3. Rate limit: máximo 1 recordatorio por `cart_id`.
    4. Verifica en el último instante `is_paid_check(cart_id)` para no molestar si el pago entró en paralelo.
    """

    def __init__(self) -> None:
        self.reminder_logs: dict[str, ReminderLogEntry] = {}

    def reset_for_tests(self) -> None:
        self.reminder_logs.clear()

    @staticmethod
    def is_within_commercial_window(now_utc: datetime) -> bool:
        local_dt = now_utc.astimezone(MADRID_TZ)
        minutes = local_dt.hour * 60 + local_dt.minute
        return (9 * 60) <= minutes <= (20 * 60 + 30)

    def run_abandoned_cart_sweep(
        self,
        candidates: list[CartCandidate],
        now_utc: datetime | None = None,
        is_paid_check: Callable[[str], bool] | None = None,
    ) -> list[ReminderLogEntry]:
        current = now_utc or datetime.now(timezone.utc)
        if not self.is_within_commercial_window(current):
            return []

        sent: list[ReminderLogEntry] = []
        threshold = current - timedelta(hours=2)

        for cand in candidates:
            if not cand.marketing_opt_in:
                continue
            if cand.is_paid:
                continue
            if cand.last_activity_at > threshold:
                continue
            if cand.cart_id in self.reminder_logs:
                continue
            # Chequeo de última milla ante concurrencia de pago
            if is_paid_check and is_paid_check(cand.cart_id):
                continue

            entry = ReminderLogEntry(
                cart_id=cand.cart_id,
                customer_id=cand.customer_id,
                kind="abandoned_cart",
                sent_at=current,
            )
            self.reminder_logs[cand.cart_id] = entry
            sent.append(entry)

        return sent
