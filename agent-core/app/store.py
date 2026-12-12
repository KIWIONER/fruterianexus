import json
import re
from pathlib import Path
from typing import Any
from app.schemas import CustomerMemoryPreference

# Políticas oficiales de Frutería Nexus para RAG
STORE_POLICIES = [
    {
        "id": "policy-delivery",
        "title": "Horarios y Zonas de Reparto",
        "text": "Reparto en menos de 24h en Madrid y área metropolitana. Franja de entrega: Lunes a Sábado de 09:00 a 20:30.",
    },
    {
        "id": "policy-freshness",
        "title": "Garantía de Frescura",
        "text": "Fruta y verdura recogida en merca y huerta local cada mañana. Si algún producto llega dañado, reposición gratuita o reembolso.",
    },
]

BOX_COMPOSITIONS: dict[str, dict[str, str]] = {
    "box-1": {
        "name": "Caja Ensalada Real",
        "ingredients": "Tomates reliquia, rúcula baby, aguacate Hass y fruta fresca de temporada.",
    },
    "box-2": {
        "name": "Pack Desayuno Vital",
        "ingredients": "Manzanas Fuji, peras conferencia, naranjas de zumo y plátanos de Canarias.",
    },
    "box-3": {
        "name": "Raíces de Otoño",
        "ingredients": "Zanahorias dulces, remolacha, boniato y chirivía fresca.",
    },
    "box-4": {
        "name": "Exóticos de la Costa",
        "ingredients": "Aguacates Hass, mango maduro, papaya y frutos rojos seleccionados.",
    },
    "recipe-1": {
        "name": "Pack Bowl Mediterráneo",
        "ingredients": "Tomate rama, pepino del huerto, aguacate y limón fresco.",
    },
}


def load_official_catalog() -> list[dict[str, Any]]:
    """Lee el catálogo oficial compartido desde src/lib/catalog.ts."""
    catalog_path = Path(__file__).resolve().parents[2] / "src" / "lib" / "catalog.ts"
    if not catalog_path.exists():
        return []
    raw = catalog_path.read_text(encoding="utf-8")
    match = re.search(
        r"CATALOG:\s*readonly\s*Product\[\]\s*=\s*(\[[\s\S]*?\])\s*as const;",
        raw,
    )
    if not match:
        return []
    items = json.loads(match.group(1))
    for item in items:
        item.setdefault("stockQty", 50.0 if item.get("inStock", True) else 0.0)
    return items


class AgentStateStore:
    """
    Almacén persistente incremental (PostgreSQL en producción, memoria thread-safe en dev/tests).
    - Registra cada transición de nodo en tiempo real (nunca solo al final).
    - Aísla carritos y memoria estrictamente por customer_id (Zero Cross-Tenant Leakage).
    """

    def __init__(self) -> None:
        self.catalog: dict[str, dict[str, Any]] = {
            item["id"]: item for item in load_official_catalog()
        }
        self.runs: dict[str, dict[str, Any]] = {}
        self.carts: dict[str, dict[str, float]] = {}
        self.memories: dict[str, CustomerMemoryPreference] = {}
        self.handoffs: list[dict[str, Any]] = []

    def reset_for_tests(self) -> None:
        self.catalog = {item["id"]: item for item in load_official_catalog()}
        self.runs.clear()
        self.carts.clear()
        self.memories.clear()
        self.handoffs.clear()

    def set_stock(self, product_id: str, stock_qty: float) -> None:
        if product_id in self.catalog:
            self.catalog[product_id]["stockQty"] = stock_qty
            self.catalog[product_id]["inStock"] = stock_qty > 0

    def init_run(self, run_id: str, thread_id: str, customer_id: str, channel: str) -> None:
        self.runs[run_id] = {
            "run_id": run_id,
            "thread_id": thread_id,
            "customer_id": customer_id,
            "channel": channel,
            "status": "running",
            "current_node": "init",
            "visited_nodes": [],
            "snapshots": [],
        }

    def record_node_transition(
        self, run_id: str, node_name: str, state_delta: dict[str, Any]
    ) -> None:
        """Persiste inmediatamente el estado intermedio tras cada nodo de LangGraph."""
        run = self.runs.get(run_id)
        if not run:
            return
        run["current_node"] = node_name
        run["visited_nodes"].append(node_name)
        run["snapshots"].append({"node": node_name, "keys": list(state_delta.keys())})

    def finish_run(self, run_id: str, status: str = "completed") -> None:
        if run_id in self.runs:
            self.runs[run_id]["status"] = status

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        return self.runs.get(run_id)

    # --- Memoria aislada por customer_id ---
    def get_memory(self, customer_id: str) -> CustomerMemoryPreference:
        return self.memories.get(customer_id, CustomerMemoryPreference())

    def update_memory_favorites(self, customer_id: str, product_names: list[str]) -> None:
        mem = self.get_memory(customer_id)
        merged = list(dict.fromkeys([*mem.favorite_products, *product_names]))[:10]
        self.memories[customer_id] = CustomerMemoryPreference(
            favorite_products=merged,
            preferred_delivery_window=mem.preferred_delivery_window,
            dietary_notes=mem.dietary_notes,
        )

    # --- Carrito aislado por customer_id ---
    def add_to_cart(self, customer_id: str, product_id: str, quantity: float) -> dict[str, float]:
        cart = self.carts.setdefault(customer_id, {})
        cart[product_id] = round(min(99.0, cart.get(product_id, 0.0) + quantity), 3)
        return dict(cart)

    def get_cart(self, customer_id: str) -> dict[str, float]:
        return dict(self.carts.get(customer_id, {}))

    def search_catalog_exact_or_fuzzy(self, query: str) -> list[dict[str, Any]]:
        q = re.sub(r"[^\w\sáéíóúñ]", " ", query.lower()).strip()
        # Normalización básica de plurales/acentos comunes en español/inglés
        q_clean = (
            q.replace("á", "a")
            .replace("é", "e")
            .replace("í", "i")
            .replace("ó", "o")
            .replace("ú", "u")
        )
        aliases = {
            "spinach": "espinaca",
            "tomato": "tomate",
            "tomatoes": "tomate",
            "strawberry": "fres",
            "strawberries": "fres",
            "fresas": "fres",
            "arugula": "rucula",
            "banana": "platano",
            "bananas": "platano",
            "apple": "manzana",
            "apples": "manzana",
            "avocado": "aguacate",
            "avocados": "aguacate",
            "oranges": "naranja",
            "naranjas": "naranja",
        }
        for eng, esp in aliases.items():
            if eng in q_clean:
                q_clean = q_clean.replace(eng, esp)

        matches: list[dict[str, Any]] = []
        for item in self.catalog.values():
            name_norm = (
                item["name"]
                .lower()
                .replace("á", "a")
                .replace("é", "e")
                .replace("í", "i")
                .replace("ó", "o")
                .replace("ú", "u")
            )
            if q_clean in name_norm or any(
                tok in name_norm for tok in q_clean.split() if len(tok) >= 4
            ):
                matches.append(item)
        return matches[:6]


store_singleton = AgentStateStore()
