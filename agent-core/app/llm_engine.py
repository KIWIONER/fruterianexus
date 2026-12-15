from datetime import date
import logging
import os
import re
import httpx
from app.schemas import VerifiedProductQuote

logger = logging.getLogger("agent-core.llm")

PRICE_MENTION_REGEX = re.compile(r"(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur\b)", re.IGNORECASE)


class DailyTokenBudget:
    """Control FinOps (OWASP LLM10) para limitar el consumo diario de tokens LLM."""

    def __init__(self) -> None:
        self._day = date.today()
        self._used_tokens = 0

    def _rollover_if_needed(self) -> None:
        today = date.today()
        if today != self._day:
            self._day = today
            self._used_tokens = 0

    def max_budget(self) -> int:
        raw = os.getenv("DAILY_LLM_TOKEN_BUDGET", "250000")
        try:
            return max(0, int(raw))
        except ValueError:
            return 250000

    def has_budget(self) -> bool:
        self._rollover_if_needed()
        return self._used_tokens < self.max_budget()

    def record_usage(self, tokens: int) -> None:
        self._rollover_if_needed()
        self._used_tokens += max(0, tokens)

    def reset_for_tests(self) -> None:
        self._day = date.today()
        self._used_tokens = 0


token_budget = DailyTokenBudget()


def verify_llm_price_integrity(
    llm_text: str, verified_quotes: list[VerifiedProductQuote]
) -> bool:
    """
    Verificador Post-LLM (Default-Deny):
    Comprueba que todo importe en EUR mencionado por el LLM coincide exactamente
    con alguno de los precios reales de `verified_quotes`.
    """
    allowed_cents = {q.price_cents for q in verified_quotes}
    for match in PRICE_MENTION_REGEX.finditer(llm_text):
        raw_num = match.group(1).replace(",", ".")
        try:
            cents = int(round(float(raw_num) * 100))
        except ValueError:
            return False
        if cents not in allowed_cents:
            return False
    return True


def _build_grounded_prompt(
    question: str,
    hybrid_context: str | None,
    verified_quotes: list[VerifiedProductQuote],
    system_guardrail: str,
) -> tuple[str, str]:
    quotes_block = "\n".join(
        f"- {q.name}: {q.price_cents / 100:.2f} €/{q.unit} "
        f"({'Disponible' if q.available else 'Sin stock'})"
        for q in verified_quotes
    ) or "Sin cotizaciones directas."

    system_prompt = (
        f"Eres el asistente comercial de Frutería Nexus. {system_guardrail}\n"
        "Responde de forma breve, amable y en español usando ÚNICAMENTE los datos verificados."
    )
    user_prompt = (
        f"Pregunta del cliente: {question}\n\n"
        f"Contexto de catálogo/recetas: {hybrid_context or 'Consulta general'}\n\n"
        f"Precios y stock oficiales:\n{quotes_block}"
    )
    return system_prompt, user_prompt


async def synthesize_with_llm(
    question: str,
    hybrid_context: str | None,
    verified_quotes: list[VerifiedProductQuote],
    system_guardrail: str,
    client: httpx.AsyncClient | None = None,
) -> str | None:
    """
    Invoca GPU propia (Ollama / OpenAI-compatible) o Gemini con timeout acotado,
    presupuesto FinOps y verificación post-LLM de precios.
    Si la GPU está apagada o inalcanzable, retorna None para degradar a LangGraph determinista.
    """
    if not token_budget.has_budget():
        return None

    provider = os.getenv("LLM_PROVIDER", "").strip().lower()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("LLM_API_KEY", "").strip()
    raw_base_url = os.getenv("LLM_BASE_URL", "").strip()

    use_ollama = provider == "ollama"
    use_gemini = bool(gemini_key) and not use_ollama and provider != "openai"
    use_openai_compatible = use_ollama or (not use_gemini and (bool(openai_key) or bool(raw_base_url)))

    if not use_gemini and not use_openai_compatible:
        return None

    system_prompt, user_prompt = _build_grounded_prompt(
        question=question,
        hybrid_context=hybrid_context,
        verified_quotes=verified_quotes,
        system_guardrail=system_guardrail,
    )

    owned_client = client is None
    http = client or httpx.AsyncClient(timeout=12.0)

    try:
        generated_text: str | None = None
        used_tokens = 0

        if use_gemini:
            model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            resp = await http.post(
                url,
                headers={"x-goog-api-key": gemini_key, "Content-Type": "application/json"},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 350},
                },
            )
            if resp.status_code != 200:
                logger.warning("LLM OpenAI-compatible HTTP %s", resp.status_code)
                return None
            data = resp.json()
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts:
                    generated_text = str(parts[0].get("text", "")).strip()
            used_tokens = int(data.get("usageMetadata", {}).get("totalTokenCount", 150))

        elif use_openai_compatible:
            default_base = "http://127.0.0.1:11434" if use_ollama else "https://api.openai.com/v1"
            base_url = (raw_base_url or default_base).rstrip("/")
            if use_ollama and not base_url.endswith("/v1"):
                base_url = f"{base_url}/v1"
            default_model = "qwen2.5:14b" if use_ollama else "gpt-4o-mini"
            model = os.getenv("LLM_MODEL", default_model)
            headers: dict[str, str] = {"Content-Type": "application/json"}
            if openai_key:
                headers["Authorization"] = f"Bearer {openai_key}"
            gateway_secret = os.getenv("LLM_GATEWAY_SECRET", "").strip()
            if gateway_secret:
                headers["X-Alquimia-Gateway-Key"] = gateway_secret
            resp = await http.post(
                f"{base_url}/chat/completions",
                headers=headers,
                json={
                    "model": model,
                    "temperature": 0.2,
                    "max_tokens": 350,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if resp.status_code != 200:
                logger.warning("LLM OpenAI-compatible HTTP %s", resp.status_code)
                return None
            data = resp.json()
            choices = data.get("choices", [])
            if choices:
                generated_text = str(choices[0].get("message", {}).get("content", "")).strip()
            used_tokens = int(data.get("usage", {}).get("total_tokens", 150))

        token_budget.record_usage(used_tokens)

        if not generated_text:
            return None
        if not verify_llm_price_integrity(generated_text, verified_quotes):
            logger.warning("LLM reply rejected by verify_llm_price_integrity")
            return None
        return generated_text
    except Exception as exc:
        logger.warning("LLM call failed (%s): %s", type(exc).__name__, exc)
        return None
    finally:
        if owned_client:
            await http.aclose()
