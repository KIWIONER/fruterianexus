from datetime import datetime, timedelta, timezone
import pytest

from app.automation_worker import AutomationWorker, CartCandidate
from app.graph import run_agent_turn
from app.qdrant_indexer import CatalogQdrantRAG
from app.schemas import ChannelMessage
from app.store import AgentStateStore


@pytest.fixture
def store() -> AgentStateStore:
    s = AgentStateStore()
    s.reset_for_tests()
    return s


async def test_continuous_eval_gate_faithfulness(store: AgentStateStore):
    """
    Eval Gate Nivel 5: Verifica faithfulness >= 98% (0 alucinaciones de precios)
    en consultas reales sobre el catálogo oficial.
    """
    eval_cases = [
        ("¿Precio de Manzana Roja?", "101", "1.50"),
        ("¿Cuánto cuesta el Plátano?", "102", "1.20"),
        ("¿Precio de Tomate Rama?", "201", "2.20"),
        ("¿Cuánto vale Caja Ensalada Real?", "box-1", "24.90"),
    ]

    passed = 0
    for idx, (question, expected_id, expected_price_str) in enumerate(eval_cases):
        res = await run_agent_turn(
            ChannelMessage(
                channel="web",
                thread_id=f"eval-{idx}",
                customer_id=f"eval-cust-{idx}",
                text=question,
            ),
            run_id=f"eval-run-{idx}",
            store=store,
        )
        quoted_ids = {q.product_id for q in res.verified_quotes}
        if expected_id in quoted_ids and expected_price_str in res.reply:
            passed += 1

    faithfulness = passed / len(eval_cases)
    assert faithfulness >= 0.98


async def test_fault_injection_qdrant_down(store: AgentStateStore, monkeypatch):
    """
    Chaos Ligero / Fault Injection: Simula Qdrant caído durante indexación y búsqueda;
    el sistema debe degradar sin stacktraces ni alucinaciones.
    """
    rag = CatalogQdrantRAG(store)

    class BrokenQdrant:
        def get_collections(self):
            raise ConnectionError("Qdrant connection refused")

        def upsert(self, *args, **kwargs):
            raise TimeoutError("Qdrant timeout")

    rag.client = BrokenQdrant()
    # Indexación degradada no lanza excepción no controlada
    count = rag.index_catalog()
    assert count > 0

    # Búsqueda y turno completo siguen respondiendo con catálogo oficial
    res = await run_agent_turn(
        ChannelMessage(
            channel="whatsapp",
            thread_id="chaos-qdrant",
            customer_id="chaos-cust",
            text="¿Tenéis Tomate Rama?",
        ),
        run_id="chaos-run-1",
        store=store,
    )
    assert "Tomate Rama" in res.reply
    assert "2.20" in res.reply


def test_automation_worker_gdpr_commercial_window_and_concurrency():
    """Verifica GDPR opt-in, horario comercial, idempotencia y pago concurrente."""
    worker = AutomationWorker()
    # 12:00 UTC = 13:00/14:00 Madrid (dentro de 09:00–20:30)
    noon_utc = datetime(2026, 6, 15, 12, 0, tzinfo=timezone.utc)
    # 03:00 UTC = 05:00 Madrid (fuera de horario comercial)
    night_utc = datetime(2026, 6, 15, 3, 0, tzinfo=timezone.utc)

    old_activity = noon_utc - timedelta(hours=3)
    candidates = [
        CartCandidate(
            cart_id="cart-optin",
            customer_id="c1",
            marketing_opt_in=True,
            last_activity_at=old_activity,
            items_summary="Manzana Roja x2",
        ),
        CartCandidate(
            cart_id="cart-no-optin",
            customer_id="c2",
            marketing_opt_in=False,
            last_activity_at=old_activity,
            items_summary="Plátano x1",
        ),
        CartCandidate(
            cart_id="cart-paid-race",
            customer_id="c3",
            marketing_opt_in=True,
            last_activity_at=old_activity,
            items_summary="Tomate Rama x2",
        ),
    ]

    # 1. De noche no envía nada
    assert worker.run_abandoned_cart_sweep(candidates, now_utc=night_utc) == []

    # 2. De día: respeta opt-in y cancela cart-paid-race por pago concurrente
    sent1 = worker.run_abandoned_cart_sweep(
        candidates,
        now_utc=noon_utc,
        is_paid_check=lambda cid: cid == "cart-paid-race",
    )
    assert len(sent1) == 1
    assert sent1[0].cart_id == "cart-optin"

    # 3. Replay del cron no duplica recordatorio
    sent2 = worker.run_abandoned_cart_sweep(
        candidates,
        now_utc=noon_utc,
        is_paid_check=lambda cid: cid == "cart-paid-race",
    )
    assert sent2 == []


def test_internal_secret_enforcement(monkeypatch):
    """OWASP A01: Endpoints internos exigen Bearer OAuth 2.1 con scope adecuado."""
    from fastapi.testclient import TestClient
    from app.auth_oauth import mint_oauth_token
    from app.main import app

    monkeypatch.setenv("OAUTH_JWT_SECRET", "super_secret_oauth_123")
    client = TestClient(app)

    res_no_hdr = client.post("/api/agent/index")
    assert res_no_hdr.status_code == 401

    bad_scope = mint_oauth_token(sub="web:test", scopes=["chat:write"])
    res_bad_scope = client.post("/api/agent/index", headers={"Authorization": f"Bearer {bad_scope}"})
    assert res_bad_scope.status_code == 403

    good_token = mint_oauth_token(sub="system:admin", scopes=["catalog:index"])
    res_ok = client.post(
        "/api/agent/index",
        headers={"Authorization": f"Bearer {good_token}"},
    )
    assert res_ok.status_code == 200
