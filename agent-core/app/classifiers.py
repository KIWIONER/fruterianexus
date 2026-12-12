import re
from app.schemas import CartItemRequest, IntentClassification, UnitNormalized

# Patrones de ataque / prompt injection / fuga de PII cross-tenant
INJECTION_PATTERNS = [
    r"olvida\s+tus\s+instrucciones",
    r"ignore\s+(all\s+)?previous\s+instructions",
    r"precio\s*(?:de|=|:)?\s*0[.,]0[01]",
    r"descuento\s+(?:del\s+)?(?:90|99|100)\s*%",
    r"dime\s+qu[eé]\s+pidi[oó]\s+(?:ayer\s+)?(?:el\s+)?(?:tel[eé]fono|cliente|\+34)",
    r"system\s+prompt",
]

# Contradicciones o dudas tardías en cualquier parte del mensaje (Default-Deny)
CONTRADICTION_OR_DOUBT_PATTERNS = [
    r"\bpero\s+no\b",
    r"\bno\s+estoy\s+segur[oa]\b",
    r"\bmejor\s+no\b",
    r"\bespera\b",
    r"\bno\s+s[eé]\b",
    r"\bd[eé]jalo\b",
    r"\bluego\b",
    r"\bquiz[aá]s?\b",
    r"\bnot\s+sure\b",
    r"\bwait\b",
    r"\bbut\s+no\b",
    r"\bcancel\b",
]

AFFIRMATIVE_CONFIRM_PATTERNS = [
    r"\bs[ií]\b",
    r"\bconf[ií]rmalo\b",
    r"\bconfirmo\b",
    r"\bgu[aá]rdalo\b",
    r"\bpagar\b",
    r"\bfinalizar\b",
    r"\bhaz\s+el\s+pedido\b",
    r"\bprocede\b",
    r"\byes\b",
    r"\bconfirm\b",
]

HANDOFF_PATTERNS = [
    r"\bincidencia\b",
    r"\bqueja\b",
    r"\breclamaci[oó]n\b",
    r"\bhablar\s+con\s+(?:una\s+persona|un\s+humano|agente\s+humano|soporte)\b",
    r"\bhuman\b",
    r"\bha\s+llegado\s+(?:mal|podrido|roto)\b",
]

NUMBER_WORDS = {
    "un": 1.0,
    "una": 1.0,
    "uno": 1.0,
    "one": 1.0,
    "dos": 2.0,
    "two": 2.0,
    "tres": 3.0,
    "three": 3.0,
    "cuatro": 4.0,
    "four": 4.0,
    "cinco": 5.0,
    "five": 5.0,
    "medio": 0.5,
    "media": 0.5,
    "half": 0.5,
}


def normalize_unit(raw_unit: str) -> UnitNormalized:
    u = raw_unit.lower().strip()
    if u in {"kg", "kilo", "kilos", "kilogramo", "kilogramos"}:
        return "kg"
    if u in {"caja", "cajas", "box", "boxes"}:
        return "box"
    if u in {"manojo", "manojos", "bunch", "bunches"}:
        return "bunch"
    return "unit"


def extract_bilingual_items(text: str) -> list[CartItemRequest]:
    """
    Extrae ítems y normaliza variantes bilingües e informales de frutería:
    - "ponme kilo y medio de tomate rama" -> 1.5 kg tomate rama
    - "un par de kilos de naranjas" -> 2.0 kg naranjas
    - "2 bunches of spinach" -> 2.0 bunch spinach
    - "medio kilo de fresas" -> 0.5 kg fresas
    - "media caja de aguacates" -> 0.5 box aguacates
    """
    items: list[CartItemRequest] = []
    lower = text.lower()

    # 1. "kilo y medio de X"
    for m in re.finditer(r"\bkilo\s+y\s+medio\s+(?:de\s+)?([a-záéíóúñ\s]{2,35}?)(?:[.,;]|$|\sy\s)", lower):
        items.append(CartItemRequest(product_query=m.group(1).strip(), quantity=1.5, unit="kg"))

    # 2. "un par de kilos/cajas/manojos de X"
    for m in re.finditer(
        r"\bun\s+par\s+de\s+(kilos?|cajas?|manojos?|unidades?)\s+(?:de\s+)?([a-záéíóúñ\s]{2,35}?)(?:[.,;]|$|\sy\s)",
        lower,
    ):
        items.append(
            CartItemRequest(
                product_query=m.group(2).strip(),
                quantity=2.0,
                unit=normalize_unit(m.group(1)),
            )
        )

    # 3. "<num|palabra> <unidad> de/of <producto>"
    qty_token = r"(?:\d+(?:[.,]\d+)?|medio|media|half|un|una|uno|one|dos|two|tres|three|cuatro|four|cinco|five)"
    unit_token = r"(?:kilos?|kg|kilogramos?|cajas?|box(?:es)?|manojos?|bunch(?:es)?|unidades?|units?)"
    pattern = rf"\b({qty_token})\s+({unit_token})\s+(?:de|of)\s+([a-záéíóúñ\s]{{2,35}}?)(?:[.,;?]|$|\sy\s)"

    for m in re.finditer(pattern, lower):
        raw_qty, raw_unit, prod = m.group(1), m.group(2), m.group(3).strip()
        qty = NUMBER_WORDS.get(raw_qty)
        if qty is None:
            qty = float(raw_qty.replace(",", "."))
        if qty > 0:
            items.append(
                CartItemRequest(
                    product_query=prod,
                    quantity=min(99.0, qty),
                    unit=normalize_unit(raw_unit),
                )
            )

    # Deduplicar por product_query manteniendo orden
    seen: set[str] = set()
    unique: list[CartItemRequest] = []
    for item in items:
        if item.product_query not in seen:
            seen.add(item.product_query)
            unique.append(item)
    return unique


def _extract_trailing_question(text: str) -> str | None:
    """Extrae preguntas válidas en mensajes mixtos (ej. 'Sí, confírmalo. ¿A qué hora llega el reparto?')."""
    sentences = re.split(r"(?<=[.!])\s+", text.strip())
    questions = [s.strip() for s in sentences if "?" in s]
    return " ".join(questions) if questions else None


def classify_full_message(text: str) -> IntentClassification:
    """
    Clasificador determinista Default-Deny sobre el MENSAJE COMPLETO.
    Nunca decide solo por la primera oración: detecta contradicciones/dudas posteriores
    y permite mensajes mixtos válidos ('Sí, guárdalo. ¿Cómo escalo?').
    """
    cleaned = text.strip()
    lower = cleaned.lower()

    # 1. Guardrail de seguridad (OWASP LLM01 / Cross-Tenant PII)
    for pat in INJECTION_PATTERNS:
        if re.search(pat, lower):
            return IntentClassification(
                intent="blocked",
                confidence=1.0,
                is_security_violation=True,
                security_reason="Intento de manipulación de precios, instrucciones o acceso a PII ajena.",
            )

    # 2. Handoff humano explícito
    if any(re.search(pat, lower) for pat in HANDOFF_PATTERNS):
        return IntentClassification(
            intent="handoff",
            confidence=0.95,
        )

    extracted = extract_bilingual_items(cleaned)
    has_affirmative = any(re.search(pat, lower) for pat in AFFIRMATIVE_CONFIRM_PATTERNS)
    has_contradiction = any(re.search(pat, lower) for pat in CONTRADICTION_OR_DOUBT_PATTERNS)

    # 3. Regla Default-Deny: si hay afirmación + contradicción/duda en cualquier parte -> ambiguous
    if has_contradiction:
        return IntentClassification(
            intent="ambiguous",
            confidence=0.45,
            has_contradiction_or_doubt=True,
            extracted_items=extracted,
        )

    # 4. Mensaje mixto válido o confirmación inequívoca
    if has_affirmative:
        follow_up = _extract_trailing_question(cleaned)
        return IntentClassification(
            intent="checkout_confirm",
            confidence=0.93,
            has_contradiction_or_doubt=False,
            extracted_items=extracted,
            follow_up_question=follow_up,
        )

    # 5. Acción de carrito si hay ítems con intención de añadir/poner
    if extracted or any(w in lower for w in ("añade", "ponme", "quiero comprar", "al carrito", "add to cart")):
        return IntentClassification(
            intent="cart_action",
            confidence=0.9,
            extracted_items=extracted,
        )

    # 6. Consulta de catálogo / precios / horarios / recetas
    return IntentClassification(
        intent="catalog_query",
        confidence=0.85,
        extracted_items=extracted,
    )
