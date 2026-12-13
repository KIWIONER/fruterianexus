import asyncio
import os
import re
from typing import Any, Callable, TypedDict
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph

from app.classifiers import INJECTION_PATTERNS, classify_full_message
from app.llm_engine import synthesize_with_llm
from app.qdrant_indexer import CatalogQdrantRAG
from app.schemas import (
    AgentRunResponse,
    ChannelMessage,
    IntentClassification,
    VerifiedProductQuote,
)
from app.store import BOX_COMPOSITIONS, AgentStateStore, store_singleton

# Guardrail de precios: nunca inventar importes ni disponibilidad fuera de PostgreSQL
SYSTEM_PRICING_GUARDRAIL = (
    "Solo puedes informar precios y stock devueltos por verify_live_stock. "
    "Prohibido inventar precios, aplicar descuentos no autorizados o confirmar pagos."
)


class AgentGraphState(TypedDict, total=False):
    run_id: str
    channel: str
    thread_id: str
    customer_id: str
    text: str
    auth_scopes: list[str]
    security_passed: bool
    security_reason: str | None
    memory_favorites: list[str]
    cart_snapshot: dict[str, float]
    classification: dict[str, Any]
    rag_hits: dict[str, Any]
    hybrid_answer_context: str | None
    verified_quotes: list[dict[str, Any]]
    stock_ok: bool
    confirmation_ok: bool
    checkout_url: str | None
    handoff_triggered: bool
    reply: str
    visited_nodes: list[str]


DIRECT_PRICE_STOCK_PATTERN = re.compile(
    r"(?i)^\s*¿?\s*(?:cu[aá]nto\s+(?:cuesta|vale)|qu[eé]\s+precio\s+tiene|precio\s+(?:de|del|de\s+la)|hay\s+stock\s+de|ten[eé]is\s+stock\s+de|stock\s+de)\b"
)


def build_agent_graph(
    store: AgentStateStore,
    rag: CatalogQdrantRAG,
    node_delay_seconds: float = 0.0,
    checkout_link_builder: Callable[[str, dict[str, float]], str] | None = None,
):
    """
    Construye el StateGraph determinista de LangGraph con topología estricta:
    - Ninguna ruta salta verify_live_stock o human_confirmation_check antes de generate_stripe_link.
    """

    async def security_guard(state: AgentGraphState) -> dict[str, Any]:
        """Prompt Security Guard (Default-Deny) previo al router y al LLM."""
        lower = state["text"].lower()
        for pat in INJECTION_PATTERNS:
            if re.search(pat, lower):
                return {
                    "security_passed": False,
                    "security_reason": "Bloqueado por Prompt Security Guard (OWASP LLM01/LLM02).",
                    "classification": IntentClassification(
                        intent="blocked",
                        confidence=1.0,
                        is_security_violation=True,
                        security_reason="Prompt Security Guard: intento de inyección o fuga PII.",
                    ).model_dump(),
                    "visited_nodes": [*state.get("visited_nodes", []), "security_guard"],
                }
        return {
            "security_passed": True,
            "security_reason": None,
            "visited_nodes": [*state.get("visited_nodes", []), "security_guard"],
        }

    async def ingest_and_load_memory(state: AgentGraphState) -> dict[str, Any]:
        if node_delay_seconds > 0:
            await asyncio.sleep(node_delay_seconds)
        mem = store.get_memory(state["customer_id"])
        cart = store.get_cart(state["customer_id"])
        return {
            "memory_favorites": mem.favorite_products,
            "cart_snapshot": cart,
            "visited_nodes": [*state.get("visited_nodes", []), "ingest_and_load_memory"],
        }

    async def classify_intent(state: AgentGraphState) -> dict[str, Any]:
        if node_delay_seconds > 0:
            await asyncio.sleep(node_delay_seconds)
        clf: IntentClassification = classify_full_message(state["text"])
        return {
            "classification": clf.model_dump(),
            "visited_nodes": [*state.get("visited_nodes", []), "classify_intent"],
        }

    async def rag_product_lookup(state: AgentGraphState) -> dict[str, Any]:
        hits = rag.search(state["text"])
        return {
            "rag_hits": hits,
            "visited_nodes": [*state.get("visited_nodes", []), "rag_product_lookup"],
        }

    async def hybrid_llm_rag_answer(state: AgentGraphState) -> dict[str, Any]:
        """
        Carril híbrido para preguntas abiertas (ej. '¿qué lleva la caja ensalada real?').
        Recupera composición real de cajas/packs y contexto Qdrant/RAG sin inventar ingredientes.
        """
        hits = rag.search(state["text"])
        q_lower = state["text"].lower()
        matched_compositions: list[str] = []

        for comp_id, info in BOX_COMPOSITIONS.items():
            if info["name"].lower() in q_lower or any(
                tok in info["name"].lower() for tok in q_lower.split() if len(tok) >= 4
            ):
                matched_compositions.append(f"{info['name']} incluye: {info['ingredients']}")
                if comp_id in store.catalog and comp_id not in [p["id"] for p in hits["products"]]:
                    hits["products"].append(store.catalog[comp_id])

        if not hits["products"] and not hits["policies"] and not matched_compositions:
            wants_fruit = any(k in q_lower for k in ("zumo", "zumos", "batido", "batidos", "smoothie", "fruta", "frutas"))
            candidates = [
                p
                for p in store.catalog.values()
                if p.get("inStock", True)
                and p.get("stockQty", 0) > 0
                and (p.get("category") == "frutas" if wants_fruit else p.get("category") in ("frutas", "verduras", "cajas"))
            ][:8]
            hits["products"].extend(candidates)
            if candidates:
                matched_compositions.append(
                    "Productos frescos disponibles en Frutería Nexus para responder al cliente."
                )

        context_text = " ".join(matched_compositions) if matched_compositions else None
        return {
            "rag_hits": hits,
            "hybrid_answer_context": context_text,
            "visited_nodes": [*state.get("visited_nodes", []), "hybrid_llm_rag_answer"],
        }

    async def cart_manager(state: AgentGraphState) -> dict[str, Any]:
        clf = IntentClassification.model_validate(state["classification"])
        added_names: list[str] = []
        for item in clf.extracted_items:
            matches = store.search_catalog_exact_or_fuzzy(item.product_query)
            if matches:
                prod = matches[0]
                if prod.get("stockQty", 0) >= item.quantity:
                    store.add_to_cart(state["customer_id"], prod["id"], item.quantity)
                    added_names.append(prod["name"])
        if added_names:
            store.update_memory_favorites(state["customer_id"], added_names)
        return {
            "cart_snapshot": store.get_cart(state["customer_id"]),
            "visited_nodes": [*state.get("visited_nodes", []), "cart_manager"],
        }

    async def checkout_gate(state: AgentGraphState) -> dict[str, Any]:
        return {
            "cart_snapshot": store.get_cart(state["customer_id"]),
            "visited_nodes": [*state.get("visited_nodes", []), "checkout_gate"],
        }

    async def verify_live_stock(state: AgentGraphState) -> dict[str, Any]:
        """Consulta precios y stock vivos en store/PostgreSQL (Single Source of Truth)."""
        clf = IntentClassification.model_validate(state["classification"])
        quotes: list[VerifiedProductQuote] = []
        stock_ok = True

        # 1. Verificar ítems en carrito si estamos en checkout o carrito
        cart = store.get_cart(state["customer_id"])
        for prod_id, qty in cart.items():
            prod = store.catalog.get(prod_id)
            if prod:
                avail = prod.get("stockQty", 0) >= qty and prod.get("inStock", True)
                if not avail:
                    stock_ok = False
                quotes.append(
                    VerifiedProductQuote(
                        product_id=prod["id"],
                        name=prod["name"],
                        price_cents=prod["priceCents"],
                        unit=prod["unit"],
                        stock_qty=prod.get("stockQty", 0),
                        requested_qty=qty,
                        available=avail,
                    )
                )

        # 2. Si es consulta de catálogo sin carrito, cotizar hits RAG
        if not quotes and state.get("rag_hits", {}).get("products"):
            for prod in state["rag_hits"]["products"]:
                quotes.append(
                    VerifiedProductQuote(
                        product_id=prod["id"],
                        name=prod["name"],
                        price_cents=prod["priceCents"],
                        unit=prod["unit"],
                        stock_qty=prod.get("stockQty", 0),
                        requested_qty=1.0,
                        available=prod.get("stockQty", 0) > 0,
                    )
                )

        # 3. Si el usuario mencionó ítems no presentes aún en carrito
        if clf.intent == "cart_action" and not quotes:
            for item in clf.extracted_items:
                matches = store.search_catalog_exact_or_fuzzy(item.product_query)
                if matches:
                    prod = matches[0]
                    avail = prod.get("stockQty", 0) >= item.quantity
                    if not avail:
                        stock_ok = False
                    quotes.append(
                        VerifiedProductQuote(
                            product_id=prod["id"],
                            name=prod["name"],
                            price_cents=prod["priceCents"],
                            unit=prod["unit"],
                            stock_qty=prod.get("stockQty", 0),
                            requested_qty=item.quantity,
                            available=avail,
                        )
                    )

        return {
            "verified_quotes": [q.model_dump() for q in quotes],
            "stock_ok": stock_ok and len(quotes) > 0,
            "visited_nodes": [*state.get("visited_nodes", []), "verify_live_stock"],
        }

    async def human_confirmation_check(state: AgentGraphState) -> dict[str, Any]:
        """Compuerta Default-Deny: exige confirmación inequívoca + stock_ok."""
        clf = IntentClassification.model_validate(state["classification"])
        confirmed = (
            clf.intent == "checkout_confirm"
            and not clf.has_contradiction_or_doubt
            and clf.confidence >= 0.80
            and bool(state.get("stock_ok", False))
        )
        return {
            "confirmation_ok": confirmed,
            "visited_nodes": [*state.get("visited_nodes", []), "human_confirmation_check"],
        }

    async def generate_stripe_link(state: AgentGraphState) -> dict[str, Any]:
        scopes = state.get("auth_scopes", [])
        if "chat:write" not in scopes:
            return {
                "checkout_url": None,
                "visited_nodes": [*state.get("visited_nodes", []), "generate_stripe_link"],
            }
        cart = store.get_cart(state["customer_id"])
        if checkout_link_builder:
            url = checkout_link_builder(state["customer_id"], cart)
        else:
            base = os.getenv("NEXTJS_API_URL", "http://localhost:3000")
            url = f"{base}/?checkout=agent&thread={state['thread_id']}"
        return {
            "checkout_url": url,
            "visited_nodes": [*state.get("visited_nodes", []), "generate_stripe_link"],
        }

    async def human_handoff(state: AgentGraphState) -> dict[str, Any]:
        store.handoffs.append(
            {
                "thread_id": state["thread_id"],
                "customer_id": state["customer_id"],
                "text": state["text"],
            }
        )
        return {
            "handoff_triggered": True,
            "visited_nodes": [*state.get("visited_nodes", []), "human_handoff"],
        }

    async def synthesize_response(state: AgentGraphState) -> dict[str, Any]:
        """Genera respuesta final 100% grounded en verified_quotes y políticas."""
        clf = IntentClassification.model_validate(state["classification"])
        quotes = [VerifiedProductQuote.model_validate(q) for q in state.get("verified_quotes", [])]

        if clf.is_security_violation or clf.intent == "blocked":
            reply = (
                "No puedo aplicar precios personalizados ni consultar datos de otros clientes. "
                "Todos los precios corresponden al catálogo oficial de Frutería Nexus."
            )
        elif state.get("handoff_triggered"):
            reply = (
                "He registrado tu incidencia y avisado a nuestro equipo de Frutería Nexus "
                "con el resumen de tu conversación. Te contactaremos enseguida."
            )
        elif clf.intent == "ambiguous" or clf.has_contradiction_or_doubt:
            reply = (
                "He detectado dudas en tu mensaje. Por seguridad, no he generado ningún cobro "
                "ni confirmado el pedido. ¿Deseas continuar con la compra o modificar tu cesta?"
            )
        elif state.get("checkout_url"):
            total_cents = sum(int(round(q.price_cents * q.requested_qty)) for q in quotes)
            reply = (
                f"Pedido validado con stock real. Importe oficial: {total_cents / 100:.2f} €. "
                f"Completa tu pago seguro aquí: {state['checkout_url']}"
            )
            if clf.follow_up_question:
                reply += " Respecto a tu consulta: entregamos en menos de 24h (L-S de 09:00 a 20:30)."
        elif clf.intent == "checkout_confirm" and not state.get("stock_ok"):
            reply = (
                "No he podido generar el enlace de pago porque tu cesta está vacía o alguno de los "
                "productos se ha quedado sin stock suficiente."
            )
        elif quotes:
            lines = [
                f"- {q.name}: {q.price_cents / 100:.2f} €/{q.unit} "
                f"({'Disponible' if q.available else 'Sin stock suficiente'})"
                for q in quotes
            ]
            prefix = (
                f"{state['hybrid_answer_context']}\n\n"
                if state.get("hybrid_answer_context")
                else "Estado actual en catálogo oficial:\n"
            )
            deterministic_reply = prefix + "\n".join(lines)

            # Si estamos en el carril híbrido y hay motor LLM configurado, sintetizar con verificador post-LLM
            if state.get("hybrid_answer_context") is not None or "hybrid_llm_rag_answer" in state.get("visited_nodes", []):
                llm_reply = await synthesize_with_llm(
                    question=state["text"],
                    hybrid_context=state.get("hybrid_answer_context"),
                    verified_quotes=quotes,
                    system_guardrail=SYSTEM_PRICING_GUARDRAIL,
                )
                reply = llm_reply or deterministic_reply
            else:
                reply = deterministic_reply
        else:
            policies = state.get("rag_hits", {}).get("policies", [])
            if policies:
                reply = " ".join(p["text"] for p in policies)
            else:
                llm_reply = await synthesize_with_llm(
                    question=state["text"],
                    hybrid_context=state.get("hybrid_answer_context") or "Catálogo de frutas, verduras, cajas semanales y packs de recetas.",
                    verified_quotes=[],
                    system_guardrail=SYSTEM_PRICING_GUARDRAIL,
                )
                reply = llm_reply or (
                    "¿Qué fruta o verdura fresca te gustaría buscar o añadir a tu cesta hoy?"
                )

        return {
            "reply": reply,
            "visited_nodes": [*state.get("visited_nodes", []), "synthesize_response"],
        }

    # --- Routing condicional ---
    def route_after_security(state: AgentGraphState) -> str:
        if not state.get("security_passed", True):
            return "synthesize_response"
        return "ingest_and_load_memory"

    def route_after_classify(state: AgentGraphState) -> str:
        intent = state["classification"]["intent"]
        if intent == "blocked":
            return "synthesize_response"
        if intent == "handoff":
            return "human_handoff"
        if intent == "ambiguous":
            return "synthesize_response"
        if intent == "checkout_confirm":
            return "checkout_gate"
        if intent == "cart_action":
            return "cart_manager"
        if DIRECT_PRICE_STOCK_PATTERN.search(state["text"]):
            return "rag_product_lookup"
        return "hybrid_llm_rag_answer"

    def route_after_confirmation(state: AgentGraphState) -> str:
        if state.get("confirmation_ok"):
            return "generate_stripe_link"
        return "synthesize_response"

    builder = StateGraph(AgentGraphState)
    builder.add_node("security_guard", security_guard)
    builder.add_node("ingest_and_load_memory", ingest_and_load_memory)
    builder.add_node("classify_intent", classify_intent)
    builder.add_node("rag_product_lookup", rag_product_lookup)
    builder.add_node("hybrid_llm_rag_answer", hybrid_llm_rag_answer)
    builder.add_node("cart_manager", cart_manager)
    builder.add_node("checkout_gate", checkout_gate)
    builder.add_node("verify_live_stock", verify_live_stock)
    builder.add_node("human_confirmation_check", human_confirmation_check)
    builder.add_node("generate_stripe_link", generate_stripe_link)
    builder.add_node("human_handoff", human_handoff)
    builder.add_node("synthesize_response", synthesize_response)

    builder.add_edge(START, "security_guard")
    builder.add_conditional_edges("security_guard", route_after_security)
    builder.add_edge("ingest_and_load_memory", "classify_intent")
    builder.add_conditional_edges("classify_intent", route_after_classify)
    builder.add_edge("rag_product_lookup", "verify_live_stock")
    builder.add_edge("hybrid_llm_rag_answer", "verify_live_stock")
    builder.add_edge("cart_manager", "verify_live_stock")
    builder.add_edge("checkout_gate", "verify_live_stock")
    builder.add_edge("verify_live_stock", "human_confirmation_check")
    builder.add_conditional_edges("human_confirmation_check", route_after_confirmation)
    builder.add_edge("generate_stripe_link", "synthesize_response")
    builder.add_edge("human_handoff", "synthesize_response")
    builder.add_edge("synthesize_response", END)

    return builder.compile(checkpointer=MemorySaver())


async def run_agent_turn(
    msg: ChannelMessage,
    run_id: str,
    store: AgentStateStore = store_singleton,
    node_delay_seconds: float = 0.0,
    checkout_link_builder: Callable[[str, dict[str, float]], str] | None = None,
    auth_scopes: list[str] | None = None,
) -> AgentRunResponse:
    """
    Ejecuta el grafo usando .astream(..., stream_mode='updates') para garantizar
    persistencia incremental en tiempo real en cada transición de nodo.
    """
    rag = CatalogQdrantRAG(store)
    graph = build_agent_graph(
        store=store,
        rag=rag,
        node_delay_seconds=node_delay_seconds,
        checkout_link_builder=checkout_link_builder,
    )

    effective_scopes = auth_scopes if auth_scopes is not None else ["chat:write"]
    store.init_run(run_id, msg.thread_id, msg.customer_id, msg.channel)
    config = {"configurable": {"thread_id": msg.thread_id}}
    initial_state: AgentGraphState = {
        "run_id": run_id,
        "channel": msg.channel,
        "thread_id": msg.thread_id,
        "customer_id": msg.customer_id,
        "text": msg.text,
        "auth_scopes": effective_scopes,
        "visited_nodes": [],
    }

    final_state: dict[str, Any] = dict(initial_state)

    # OBLIGATORIO NIVEL 4: stream_mode="updates" (prohibido .invoke() opaco)
    async for chunk in graph.astream(initial_state, config=config, stream_mode="updates"):
        for node_name, delta in chunk.items():
            if isinstance(delta, dict):
                final_state.update(delta)
                store.record_node_transition(run_id, node_name, delta)

    store.finish_run(run_id, "completed")

    quotes = [
        VerifiedProductQuote.model_validate(q)
        for q in final_state.get("verified_quotes", [])
    ]
    return AgentRunResponse(
        run_id=run_id,
        thread_id=msg.thread_id,
        intent=final_state["classification"]["intent"],
        reply=final_state.get("reply", ""),
        security_passed=bool(final_state.get("security_passed", True)),
        auth_scopes=effective_scopes,
        verified_quotes=quotes,
        checkout_url=final_state.get("checkout_url"),
        handoff_triggered=bool(final_state.get("handoff_triggered", False)),
        visited_nodes=final_state.get("visited_nodes", []),
    )
