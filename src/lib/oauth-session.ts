import { createHmac } from "crypto";

function getOAuthJwtSecret(): string {
  const secret = process.env.OAUTH_JWT_SECRET || process.env.AGENT_INTERNAL_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta OAUTH_JWT_SECRET obligatorio en producción (fail-closed).");
  }
  return "dev_only_oauth21_jwt_secret_change_in_prod";
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/**
 * Emite un token Bearer OAuth 2.1 firmado con HS256 para comunicación
 * autenticada entre Next.js y el microservicio FastAPI `agent-core`.
 */
export function mintOAuthBearerToken(params: {
  sub: string;
  scopes: readonly string[];
  ttlSeconds?: number;
}): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      sub: params.sub,
      iss: "fruterianexus-web",
      aud: "fruterianexus-agent-core",
      exp: Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 300),
      scope: params.scopes.join(" "),
    })
  );

  const signingInput = `${header}.${payload}`;
  const sig = createHmac("sha256", getOAuthJwtSecret())
    .update(signingInput)
    .digest("base64url");

  return `${signingInput}.${sig}`;
}
