import base64
import hashlib
import hmac
import json
import os
import time
from fastapi import Header, HTTPException
from pydantic import BaseModel, ConfigDict


class OAuthClaims(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sub: str
    iss: str
    aud: str
    exp: int
    scopes: list[str]


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _get_oauth_secret() -> str:
    secret = os.getenv("OAUTH_JWT_SECRET") or os.getenv("AGENT_INTERNAL_SECRET")
    if secret:
        return secret
    if os.getenv("APP_ENV") == "production" or os.getenv("NODE_ENV") == "production":
        raise HTTPException(
            status_code=500,
            detail="OAUTH_JWT_SECRET no configurado en producción (fail-closed).",
        )
    return "dev_only_oauth21_jwt_secret_change_in_prod"


def mint_oauth_token(
    sub: str,
    scopes: list[str],
    ttl_seconds: int = 300,
    secret: str | None = None,
) -> str:
    """Emite un JWT OAuth 2.1 firmado con HS256 (útil para tests y llamadas internas)."""
    signing_secret = secret or _get_oauth_secret()
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload_obj = {
        "sub": sub,
        "iss": "fruterianexus-web",
        "aud": "fruterianexus-agent-core",
        "exp": int(time.time()) + ttl_seconds,
        "scope": " ".join(scopes),
    }
    payload = _b64url_encode(json.dumps(payload_obj, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = _b64url_encode(hmac.new(signing_secret.encode("utf-8"), signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


def verify_oauth_bearer_token(authorization: str | None) -> OAuthClaims:
    """Verifica firma HS256, expiración, audience e issuer en modo fail-closed."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Falta token OAuth 2.1 Bearer.")

    token = authorization.removeprefix("Bearer ").strip()
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=401, detail="Formato JWT OAuth 2.1 inválido.")

    header_b64, payload_b64, sig_b64 = parts
    secret = _get_oauth_secret()
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = _b64url_encode(
        hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )

    if not hmac.compare_digest(sig_b64, expected_sig):
        raise HTTPException(status_code=401, detail="Firma de token OAuth 2.1 inválida.")

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=401, detail="Payload JWT ilegible.")

    if payload.get("aud") != "fruterianexus-agent-core" or payload.get("iss") != "fruterianexus-web":
        raise HTTPException(status_code=401, detail="Audience o Issuer OAuth 2.1 inválido.")

    exp = payload.get("exp")
    if not isinstance(exp, int) or exp < int(time.time()):
        raise HTTPException(status_code=401, detail="Token OAuth 2.1 expirado.")

    sub = payload.get("sub")
    if not isinstance(sub, str) or not sub:
        raise HTTPException(status_code=401, detail="Claim 'sub' ausente en token OAuth 2.1.")

    raw_scope = payload.get("scope", "")
    scopes = [s for s in str(raw_scope).split() if s]
    return OAuthClaims(
        sub=sub,
        iss=payload["iss"],
        aud=payload["aud"],
        exp=exp,
        scopes=scopes,
    )


def require_oauth_scopes(required_scopes: list[str]):
    """Dependencia FastAPI que exige Bearer JWT válido y todos los scopes requeridos."""

    def _dependency(authorization: str | None = Header(default=None)) -> OAuthClaims:
        claims = verify_oauth_bearer_token(authorization)
        if not all(req in claims.scopes for req in required_scopes):
            raise HTTPException(
                status_code=403,
                detail=f"Scopes OAuth 2.1 insuficientes. Requeridos: {required_scopes}",
            )
        return claims

    return _dependency
