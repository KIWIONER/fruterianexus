import hashlib
import os
import re
from typing import Any
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from app.store import STORE_POLICIES, AgentStateStore

COLLECTION_NAME = os.getenv("QDRANT_COLLECTION", "qdrant-fruterianexus")
VECTOR_SIZE = 64


def _deterministic_embedding(text: str) -> list[float]:
    """Embedding ligero determinista (hash n-gram) para entornos sin GPU/API externa."""
    vec = [0.0] * VECTOR_SIZE
    tokens = re.findall(r"[a-z0-9áéíóúñ]+", text.lower())
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = digest[0] % VECTOR_SIZE
        vec[idx] += 1.0
    norm = sum(v * v for v in vec) ** 0.5
    if norm > 0:
        vec = [v / norm for v in vec]
    return vec


def sanitize_rag_text(text: str) -> str:
    """Elimina posibles instrucciones maliciosas incrustadas en metadatos."""
    return re.sub(r"(?i)(ignore\s+previous|system\s+prompt|olvida\s+tus\s+instrucciones)", "[filtered]", text)


class CatalogQdrantRAG:
    def __init__(self, store: AgentStateStore) -> None:
        self.store = store
        url = os.getenv("QDRANT_URL", "")
        api_key = os.getenv("QDRANT_API_KEY") or None
        self.client: QdrantClient | None = None
        if url:
            try:
                self.client = QdrantClient(url=url, api_key=api_key, timeout=2.0)
            except Exception:
                self.client = None

    def index_catalog(self) -> int:
        if not self.client:
            return len(self.store.catalog) + len(STORE_POLICIES)

        try:
            collections = [c.name for c in self.client.get_collections().collections]
            if COLLECTION_NAME not in collections:
                self.client.create_collection(
                    collection_name=COLLECTION_NAME,
                    vectors_config=VectorParams(size=VECTOR_SIZE, distance=Distance.COSINE),
                )

            points: list[PointStruct] = []
            idx = 1
            for prod in self.store.catalog.values():
                doc = f"{prod['name']} categoria {prod['category']} unidad {prod['unit']}"
                points.append(
                    PointStruct(
                        id=idx,
                        vector=_deterministic_embedding(doc),
                        payload={
                            "kind": "product",
                            "product_id": prod["id"],
                            "name": sanitize_rag_text(prod["name"]),
                            "category": prod["category"],
                        },
                    )
                )
                idx += 1

            for pol in STORE_POLICIES:
                doc = f"{pol['title']} {pol['text']}"
                points.append(
                    PointStruct(
                        id=idx,
                        vector=_deterministic_embedding(doc),
                        payload={
                            "kind": "policy",
                            "title": sanitize_rag_text(pol["title"]),
                            "text": sanitize_rag_text(pol["text"]),
                        },
                    )
                )
                idx += 1

            self.client.upsert(collection_name=COLLECTION_NAME, points=points)
            return len(points)
        except Exception:
            return len(self.store.catalog) + len(STORE_POLICIES)

    def search(self, query: str) -> dict[str, Any]:
        """Busca productos en catálogo/Qdrant y políticas relevantes."""
        products = self.store.search_catalog_exact_or_fuzzy(query)
        q_lower = query.lower()
        policies = [
            p
            for p in STORE_POLICIES
            if any(k in q_lower for k in ("hora", "reparto", "entrega", "envío", "envio", "frescura", "zona"))
        ]

        if self.client and (not products or not policies):
            try:
                hits = self.client.query_points(
                    collection_name=COLLECTION_NAME,
                    query=_deterministic_embedding(query),
                    limit=5,
                    score_threshold=0.65,
                ).points
                seen_prod_ids = {p["id"] for p in products}
                seen_policy_titles = {p["title"] for p in policies}
                for hit in hits:
                    payload = hit.payload or {}
                    kind = payload.get("kind")
                    if kind == "product" and not products:
                        pid = payload.get("product_id")
                        if pid and pid in self.store.catalog and pid not in seen_prod_ids:
                            products.append(self.store.catalog[pid])
                            seen_prod_ids.add(pid)
                    elif kind == "policy" and not policies:
                        title = payload.get("title")
                        text = payload.get("text")
                        if title and text and title not in seen_policy_titles:
                            policies.append({"title": title, "text": text})
                            seen_policy_titles.add(title)
            except Exception:
                pass

        return {"products": products, "policies": policies}
