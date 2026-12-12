import asyncio
import hashlib
import re
import uuid
from typing import AsyncIterator, Literal
from pydantic import BaseModel, Field, ConfigDict

from app.qdrant_indexer import sanitize_rag_text
from app.store import AgentStateStore, store_singleton

InvoiceStatus = Literal[
    "uploaded",
    "ocr_extracting",
    "matching_catalog",
    "awaiting_human_review",
    "confirmed_and_applied",
    "rejected",
]


class InvoiceLineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    raw_description: str = Field(min_length=1, max_length=200)
    matched_product_id: str | None = None
    matched_product_name: str | None = None
    quantity: float = Field(gt=0)
    unit: Literal["kg", "unit", "box", "bunch"] = "kg"
    unit_cost_cents: int = Field(ge=0)
    line_total_cents: int = Field(ge=0)
    confidence: float = Field(ge=0.0, le=1.0)
    math_mismatch: bool = False


class SupplierInvoiceExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    invoice_id: str
    file_hash: str
    supplier_name: str
    document_number: str
    status: InvoiceStatus
    lines: list[InvoiceLineItem] = Field(default_factory=list)


MERCA_ABBREVIATIONS = {
    "tom.": "tomate",
    "tom": "tomate",
    "plat.": "platano",
    "can.": "canarias",
    "aguac.": "aguacate",
    "esp.": "espinaca",
    "fres.": "fresa",
    "manz.": "manzana",
    "nar.": "naranja",
    "pat.": "patata",
    "zan.": "zanahoria",
}


def detect_magic_mime(raw_bytes: bytes) -> str | None:
    """Valida magic bytes reales (PDF, JPEG, PNG). Rechaza ejecutables o texto disfrazado."""
    if raw_bytes.startswith(b"%PDF-"):
        return "application/pdf"
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return None


def _parse_euro_cents(raw: str) -> int:
    cleaned = raw.replace("€", "").replace("EUR", "").strip().replace(",", ".")
    return int(round(float(cleaned) * 100))


def _expand_merca_abbreviations(desc: str) -> str:
    tokens = desc.lower().split()
    expanded = [MERCA_ABBREVIATIONS.get(t, t) for t in tokens]
    return " ".join(expanded)


def extract_text_from_pdf_bytes(raw_bytes: bytes) -> str:
    """Extrae texto legible de un PDF nativo o stream de prueba de forma segura."""
    decoded = raw_bytes.decode("latin-1", errors="ignore")
    # Extraer literales entre paréntesis de operadores PDF Tj/TJ si existen, o texto plano
    pdf_strings = re.findall(r"\(([^()]{3,200})\)", decoded)
    if pdf_strings:
        return sanitize_rag_text("\n".join(pdf_strings))
    return sanitize_rag_text(decoded)


def parse_invoice_lines_from_text(text: str, store: AgentStateStore) -> tuple[str, str, list[InvoiceLineItem]]:
    """
    Extrae proveedor, nº de documento y líneas de albarán con chequeo aritmético
    (qty * unit_cost_cents == line_total_cents).
    """
    clean_text = sanitize_rag_text(text)

    sup_match = re.search(r"(?i)proveedor\s*:\s*([^\n\r]+)", clean_text)
    supplier = sup_match.group(1).strip()[:80] if sup_match else "Proveedor Merca"

    doc_match = re.search(r"(?i)(?:albar[aá]n|factura|n[oº]\.?)\s*:\s*([A-Z0-9\-/]+)", clean_text)
    doc_num = doc_match.group(1).strip()[:40] if doc_match else "SIN-NUM"

    lines: list[InvoiceLineItem] = []
    # Formato típico de línea: "<DESCRIPCION> | <QTY> <UNIT> | <UNIT_COST> | <TOTAL>"
    # o "<DESCRIPCION>  <QTY> kg  <UNIT_COST> €  <TOTAL> €"
    line_pattern = re.compile(
        r"([A-Za-zÁÉÍÓÚÑáéíóúñ0-9./ ª°\-]{3,60}?)\s*(?:\||;)\s*"
        r"(\d+(?:[.,]\d+)?)\s*(kg|kilos?|ud|uds|unidad(?:es)?|cajas?|c/\d+kg|manojos?)?\s*(?:\||;)\s*"
        r"(\d+(?:[.,]\d+)?)\s*(?:€|EUR)?\s*(?:\||;)\s*"
        r"(\d+(?:[.,]\d+)?)\s*(?:€|EUR)?",
        re.IGNORECASE,
    )

    for m in line_pattern.finditer(clean_text):
        raw_desc = m.group(1).strip()
        qty = float(m.group(2).replace(",", "."))
        raw_unit = (m.group(3) or "kg").lower()
        unit_cost_cents = _parse_euro_cents(m.group(4))
        line_total_cents = _parse_euro_cents(m.group(5))

        unit: Literal["kg", "unit", "box", "bunch"] = "kg"
        if "ud" in raw_unit or "unidad" in raw_unit:
            unit = "unit"
        elif "caja" in raw_unit or raw_unit.startswith("c/"):
            unit = "box"
        elif "manojo" in raw_unit:
            unit = "bunch"

        expected_total = int(round(qty * unit_cost_cents))
        math_mismatch = abs(expected_total - line_total_cents) > 5

        expanded = _expand_merca_abbreviations(raw_desc)
        matches = store.search_catalog_exact_or_fuzzy(expanded)
        matched_id = matches[0]["id"] if matches else None
        matched_name = matches[0]["name"] if matches else None
        confidence = 0.92 if matched_id else 0.55

        lines.append(
            InvoiceLineItem(
                raw_description=raw_desc,
                matched_product_id=matched_id,
                matched_product_name=matched_name,
                quantity=qty,
                unit=unit,
                unit_cost_cents=unit_cost_cents,
                line_total_cents=line_total_cents,
                confidence=confidence,
                math_mismatch=math_mismatch,
            )
        )

    return supplier, doc_num, lines


class InvoiceOCRStore:
    def __init__(self) -> None:
        self.invoices: dict[str, dict] = {}
        self.hashes: set[str] = set()

    def reset_for_tests(self) -> None:
        self.invoices.clear()
        self.hashes.clear()


invoice_ocr_store = InvoiceOCRStore()


async def stream_invoice_ocr_pipeline(
    raw_bytes: bytes,
    file_name: str,
    store: AgentStateStore = store_singleton,
    ocr_store: InvoiceOCRStore = invoice_ocr_store,
    stage_delay_seconds: float = 0.0,
) -> AsyncIterator[dict]:
    """
    Pipeline OCR incremental: persiste cada transición de estado en tiempo real
    ('uploaded' -> 'ocr_extracting' -> 'matching_catalog' -> 'awaiting_human_review').
    NUNCA modifica stock directamente (Human-in-the-Loop obligatorio).
    """
    mime = detect_magic_mime(raw_bytes)
    if not mime:
        raise ValueError("Formato de archivo no permitido (solo PDF, JPEG o PNG reales).")

    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    if file_hash in ocr_store.hashes:
        raise FileExistsError(f"Documento duplicado (hash={file_hash[:12]}).")

    invoice_id = f"inv-{uuid.uuid4().hex[:12]}"
    ocr_store.hashes.add(file_hash)
    ocr_store.invoices[invoice_id] = {
        "invoice_id": invoice_id,
        "file_name": file_name,
        "file_hash": file_hash,
        "mime_type": mime,
        "status": "uploaded",
        "visited_stages": ["uploaded"],
        "lines": [],
    }
    yield dict(ocr_store.invoices[invoice_id])

    if stage_delay_seconds > 0:
        await asyncio.sleep(stage_delay_seconds)

    ocr_store.invoices[invoice_id]["status"] = "ocr_extracting"
    ocr_store.invoices[invoice_id]["visited_stages"].append("ocr_extracting")
    extracted_text = extract_text_from_pdf_bytes(raw_bytes) if mime == "application/pdf" else ""
    yield dict(ocr_store.invoices[invoice_id])

    if stage_delay_seconds > 0:
        await asyncio.sleep(stage_delay_seconds)

    ocr_store.invoices[invoice_id]["status"] = "matching_catalog"
    ocr_store.invoices[invoice_id]["visited_stages"].append("matching_catalog")
    supplier, doc_num, lines = parse_invoice_lines_from_text(extracted_text, store)
    ocr_store.invoices[invoice_id]["supplier_name"] = supplier
    ocr_store.invoices[invoice_id]["document_number"] = doc_num
    ocr_store.invoices[invoice_id]["lines"] = [line.model_dump() for line in lines]
    yield dict(ocr_store.invoices[invoice_id])

    ocr_store.invoices[invoice_id]["status"] = "awaiting_human_review"
    ocr_store.invoices[invoice_id]["visited_stages"].append("awaiting_human_review")
    yield dict(ocr_store.invoices[invoice_id])
