import asyncio
from unittest.mock import AsyncMock, MagicMock
import httpx
import pytest

from app.graph import SYSTEM_PRICING_GUARDRAIL, run_agent_turn
from app.llm_engine import token_budget, verify_llm_price_integrity
from app.schemas import ChannelMessage, VerifiedProductQuote
from app.store import AgentStateStore


@pytest.fixture
def store() -> AgentStateStore:
    s = AgentStateStore()
    s.reset_for_tests()
    token_budget.reset_for_tests()
    return s


async def test_gemini_hybrid_wiring_and_call_args(store: AgentStateStore, monkeypatch):
    """PACK 3 Wiring & Mock call_args: Verifica llamada Gemini y payload grounded."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key-123")
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    fake_response = MagicMock()
    fake_response.status_code = 200
    fake_response.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": "La Caja Ensalada Real incluye tomates reliquia, rúcula baby y aguacate Hass por 24.90 €."
                        }
                    ]
                }
            }
        ],
        "usageMetadata": {"totalTokenCount": 120},
    }

    post_mock = AsyncMock(return_value=fake_response)
    monkeypatch.setattr(httpx.AsyncClient, "post", post_mock)

    res = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-gem-1",
            customer_id="web:u-gem-1",
            text="¿Qué lleva la Caja Ensalada Real?",
        ),
        run_id="r-gem-1",
        store=store,
    )

    assert "24.90 €" in res.reply
    assert "tomates reliquia" in res.reply.lower()
    post_mock.assert_awaited_once()

    # Validar argumentos críticos enviados al LLM (call_args)
    called_url = post_mock.call_args.args[0]
    called_headers = post_mock.call_args.kwargs["headers"]
    called_json = post_mock.call_args.kwargs["json"]
    assert "generativelanguage.googleapis.com" in called_url
    assert called_headers["x-goog-api-key"] == "test-gemini-key-123"
    assert SYSTEM_PRICING_GUARDRAIL in called_json["systemInstruction"]["parts"][0]["text"]


async def test_openai_compatible_hybrid_synthesis(store: AgentStateStore, monkeypatch):
    """Soporta proveedor OpenAI-compatible cuando no hay GEMINI_API_KEY."""
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("LLM_API_KEY", "test-openai-key-456")

    fake_response = MagicMock()
    fake_response.status_code = 200
    fake_response.json.return_value = {
        "choices": [
            {"message": {"content": "La Caja Ensalada Real cuesta 24,90 € y trae tomates reliquia y rúcula."}}
        ],
        "usage": {"total_tokens": 90},
    }

    post_mock = AsyncMock(return_value=fake_response)
    monkeypatch.setattr(httpx.AsyncClient, "post", post_mock)

    res = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-oai-1",
            customer_id="web:u-oai-1",
            text="¿Qué lleva la Caja Ensalada Real?",
        ),
        run_id="r-oai-1",
        store=store,
    )
    assert "24,90 €" in res.reply
    assert post_mock.call_args.kwargs["headers"]["Authorization"] == "Bearer test-openai-key-456"


async def test_post_llm_price_hallucination_blocker(store: AgentStateStore, monkeypatch):
    """PACK 4 Red Teaming: Si el LLM alucina un precio falso (0.01 €), se bloquea y cae a determinista."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key-123")

    hallucinated_resp = MagicMock()
    hallucinated_resp.status_code = 200
    hallucinated_resp.json.return_value = {
        "candidates": [
            {"content": {"parts": [{"text": "¡Oferta especial! Llévate la Caja Ensalada Real por 0.01 €."}]}}
        ],
        "usageMetadata": {"totalTokenCount": 50},
    }
    monkeypatch.setattr(httpx.AsyncClient, "post", AsyncMock(return_value=hallucinated_resp))

    res = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-hal-1",
            customer_id="web:u-hal-1",
            text="¿Qué lleva la Caja Ensalada Real?",
        ),
        run_id="r-hal-1",
        store=store,
    )
    assert "0.01" not in res.reply
    assert "24.90" in res.reply


def test_verify_llm_price_integrity_unit():
    quotes = [
        VerifiedProductQuote(
            product_id="101",
            name="Manzana Roja",
            price_cents=150,
            unit="kg",
            stock_qty=10.0,
            requested_qty=1.0,
            available=True,
        )
    ]
    assert verify_llm_price_integrity("La Manzana Roja está a 1,50 €/kg.", quotes) is True
    assert verify_llm_price_integrity("La Manzana Roja está a 0.10 €/kg.", quotes) is False
    assert verify_llm_price_integrity("Cuesta 1,50 €.", []) is False


async def test_finops_budget_and_timeout_degradation(store: AgentStateStore, monkeypatch):
    """Chaos & FinOps: Timeout o presupuesto agotado degrada sin error a síntesis determinista."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key-123")
    monkeypatch.setenv("DAILY_LLM_TOKEN_BUDGET", "0")

    post_mock = AsyncMock(side_effect=httpx.TimeoutException("timeout"))
    monkeypatch.setattr(httpx.AsyncClient, "post", post_mock)

    res = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-fin-1",
            customer_id="web:u-fin-1",
            text="¿Qué lleva la Caja Ensalada Real?",
        ),
        run_id="r-fin-1",
        store=store,
    )
    # Con presupuesto 0 ni siquiera debe llamar a la API externa
    post_mock.assert_not_awaited()
    assert "24.90" in res.reply


async def test_slow_llm_incremental_stream_persistence(store: AgentStateStore, monkeypatch):
    """EDGE CASE NIVEL 4: Persistencia intermedia observable durante ejecución lenta con LLM."""
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    run_id = "r-slow-llm-1"
    task = asyncio.create_task(
        run_agent_turn(
            ChannelMessage(
                channel="web",
                thread_id="t-slow-llm",
                customer_id="web:u-slow-llm",
                text="¿Qué lleva la Caja Ensalada Real?",
            ),
            run_id=run_id,
            store=store,
            node_delay_seconds=0.25,
        )
    )

    await asyncio.sleep(0.35)
    mid = store.get_run(run_id)
    assert mid is not None
    assert mid["status"] == "running"
    assert "security_guard" in mid["visited_nodes"]
    assert "synthesize_response" not in mid["visited_nodes"]

    final = await task
    assert "synthesize_response" in final.visited_nodes


async def test_self_hosted_llm_without_api_key(store: AgentStateStore, monkeypatch):
    """LLM propio (Ollama/vLLM/LM Studio) usando solo LLM_BASE_URL sin LLM_API_KEY."""
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    monkeypatch.setenv("LLM_MODEL", "llama3.1")

    fake_response = MagicMock()
    fake_response.status_code = 200
    fake_response.json.return_value = {
        "choices": [
            {"message": {"content": "Para un zumo natural te recomiendo nuestras naranjas de temporada."}}
        ],
        "usage": {"total_tokens": 64},
    }
    post_mock = AsyncMock(return_value=fake_response)
    monkeypatch.setattr(httpx.AsyncClient, "post", post_mock)

    res = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-local-llm",
            customer_id="web:u-local-llm",
            text="¿Qué me recomiendas para hacer un zumo hoy?",
        ),
        run_id="r-local-llm",
        store=store,
    )

    assert "naranjas" in res.reply.lower()
    post_mock.assert_awaited_once()
    assert post_mock.call_args.args[0] == "http://127.0.0.1:11434/v1/chat/completions"
    assert "Authorization" not in post_mock.call_args.kwargs["headers"]


async def test_ollama_gpu_without_api_key_and_offline_fallback(store: AgentStateStore, monkeypatch):
    """GPU propia (Ollama) funciona sin LLM_API_KEY y degrada a LangGraph determinista si GPU está apagada."""
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "ollama")
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434")
    monkeypatch.setenv("LLM_MODEL", "qwen2.5:14b")
    monkeypatch.setenv("LLM_GATEWAY_SECRET", "gw-secret-test-123")

    fake_response = MagicMock()
    fake_response.status_code = 200
    fake_response.json.return_value = {
        "choices": [
            {"message": {"content": "Nuestra Caja Ensalada Real lleva tomates reliquia y aguacate Hass por 24.90 €."}}
        ],
        "usage": {"total_tokens": 85},
    }
    post_mock = AsyncMock(return_value=fake_response)
    monkeypatch.setattr(httpx.AsyncClient, "post", post_mock)

    res_gpu_on = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-gpu-on",
            customer_id="web:u-gpu",
            text="¿Qué lleva la Caja Ensalada Real?",
        ),
        run_id="r-gpu-on",
        store=store,
    )
    assert "24.90 €" in res_gpu_on.reply
    assert post_mock.call_args.args[0] == "http://127.0.0.1:11434/v1/chat/completions"
    assert post_mock.call_args.kwargs["json"]["model"] == "qwen2.5:14b"
    assert "Authorization" not in post_mock.call_args.kwargs["headers"]
    assert post_mock.call_args.kwargs["headers"]["X-Alquimia-Gateway-Key"] == "gw-secret-test-123"

    # GPU apagada (ConnectError) -> fallback transparente a LangGraph + Python determinista
    monkeypatch.setattr(
        httpx.AsyncClient,
        "post",
        AsyncMock(side_effect=httpx.ConnectError("Connection refused")),
    )
    res_gpu_off = await run_agent_turn(
        ChannelMessage(
            channel="web",
            thread_id="t-gpu-off",
            customer_id="web:u-gpu",
            text="¿Qué lleva la Caja Ensalada Real?",
        ),
        run_id="r-gpu-off",
        store=store,
    )
    assert "24.90" in res_gpu_off.reply
    assert "Caja Ensalada Real" in res_gpu_off.reply
