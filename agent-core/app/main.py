import hashlib
import hmac
import os
import sys
import uuid
from pathlib import Path
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import PlainTextResponse


def _load_local_env() -> None:
    """Carga agent-core/.env sin sobrescribir variables ya definidas en el entorno."""
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


if "pytest" not in sys.modules:
    _load_local_env()

from app.auth_oauth import OAuthClaims, require_oauth_scopes
from app.graph import run_agent_turn
from app.ocr_pipeline import invoice_ocr_store, stream_invoice_ocr_pipeline
from app.qdrant_indexer import CatalogQdrantRAG
from app.schemas import AgentRunResponse, ChannelMessage
from app.store import store_singleton

app = FastAPI(
    title="Frutería Nexus Agent Core",
    version="2.0.0",
    description="Agente Comercial IA Multicanal (Web + WhatsApp) con OAuth 2.1, LangGraph y Qdrant",
)


@app.get("/health")
async def health() -> dict[str, str | int]:
    return {
        "status": "ok",
        "catalog_count": len(store_singleton.catalog),
    }


@app.post("/api/agent/index", dependencies=[Depends(require_oauth_scopes(["catalog:index"]))])
async def reindex_catalog() -> dict[str, int]:
    rag = CatalogQdrantRAG(store_singleton)
    indexed = rag.index_catalog()
    return {"indexed_points": indexed}


@app.post("/api/agent/chat", response_model=AgentRunResponse)
async def agent_chat(
    msg: ChannelMessage,
    claims: OAuthClaims = Depends(require_oauth_scopes(["chat:write"])),
) -> AgentRunResponse:
    # Aislamiento estricto: customer_id proviene exclusivamente del claim `sub` verificado
    safe_msg = ChannelMessage(
        channel=msg.channel,
        thread_id=msg.thread_id,
        customer_id=claims.sub,
        text=msg.text,
    )
    run_id = f"run-{uuid.uuid4().hex[:12]}"
    return await run_agent_turn(
        msg=safe_msg,
        run_id=run_id,
        store=store_singleton,
        auth_scopes=claims.scopes,
    )


@app.get("/api/agent/runs/{run_id}", dependencies=[Depends(require_oauth_scopes(["chat:write"]))])
async def get_run_status(run_id: str) -> dict:
    run = store_singleton.get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Run no encontrado")
    return run


@app.get("/api/webhooks/whatsapp")
async def verify_whatsapp_webhook(
    hub_mode: str | None = Query(default=None, alias="hub.mode"),
    hub_verify_token: str | None = Query(default=None, alias="hub.verify_token"),
    hub_challenge: str | None = Query(default=None, alias="hub.challenge"),
):
    expected_token = os.getenv("WHATSAPP_VERIFY_TOKEN", "fruteria_nexus_verify_token")
    if hub_mode == "subscribe" and hub_verify_token == expected_token and hub_challenge:
        return PlainTextResponse(hub_challenge, status_code=200)
    raise HTTPException(status_code=403, detail="Token de verificación WhatsApp inválido")


@app.post("/api/webhooks/whatsapp")
async def receive_whatsapp_webhook(
    request: Request,
    x_hub_signature_256: str | None = Header(default=None),
):
    raw_body = await request.body()
    app_secret = os.getenv("WHATSAPP_APP_SECRET")

    if app_secret:
        if not x_hub_signature_256 or not x_hub_signature_256.startswith("sha256="):
            raise HTTPException(status_code=403, detail="Falta firma X-Hub-Signature-256")
        expected_sig = hmac.new(
            app_secret.encode("utf-8"), raw_body, hashlib.sha256
        ).hexdigest()
        provided_sig = x_hub_signature_256.removeprefix("sha256=")
        if not hmac.compare_digest(expected_sig, provided_sig):
            raise HTTPException(status_code=403, detail="Firma WhatsApp inválida")

    payload = await request.json()
    entries = payload.get("entry", [])
    responses: list[dict] = []

    for entry in entries:
        for change in entry.get("changes", []):
            messages = change.get("value", {}).get("messages", [])
            for wa_msg in messages:
                sender = wa_msg.get("from", "unknown")
                text = wa_msg.get("text", {}).get("body", "").strip()
                if not text:
                    continue
                run_id = f"wa-{uuid.uuid4().hex[:12]}"
                res = await run_agent_turn(
                    msg=ChannelMessage(
                        channel="whatsapp",
                        thread_id=f"wa-{sender}",
                        customer_id=f"wa:{sender}",
                        text=text,
                    ),
                    run_id=run_id,
                    store=store_singleton,
                )
                responses.append({"to": sender, "reply": res.reply, "run_id": res.run_id})

    return {"processed": len(responses), "responses": responses}


@app.post("/api/ocr/extract", dependencies=[Depends(require_oauth_scopes(["ocr:write"]))])
async def ocr_extract_invoice(file: UploadFile = File(...)) -> dict:
    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Archivo demasiado grande (máximo 10MB)")

    latest: dict = {}
    try:
        async for state in stream_invoice_ocr_pipeline(raw_bytes=raw, file_name=file.filename or "albaran.pdf"):
            latest = state
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err))
    except FileExistsError as err:
        raise HTTPException(status_code=409, detail=str(err))
    return latest


@app.get("/api/ocr/invoices/{invoice_id}", dependencies=[Depends(require_oauth_scopes(["ocr:read"]))])
async def ocr_get_invoice(invoice_id: str) -> dict:
    inv = invoice_ocr_store.invoices.get(invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Albarán no encontrado")
    return inv
