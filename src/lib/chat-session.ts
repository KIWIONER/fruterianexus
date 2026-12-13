import { createHmac, randomUUID, timingSafeEqual } from "crypto";

export const CHAT_COOKIE_NAME = "fn_chat_session";

export interface ChatSession {
  readonly customerId: string;
  readonly threadId: string;
  readonly exp: number;
}

function getChatSecret(): string {
  const secret = process.env.CHAT_SESSION_SECRET;
  if (secret) {
    if (process.env.NODE_ENV === "production" && secret.length < 32) {
      throw new Error("CHAT_SESSION_SECRET debe tener al menos 32 caracteres en producción.");
    }
    return createHmac("sha256", secret).update("chat:v1").digest("hex");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta CHAT_SESSION_SECRET obligatorio e independiente en producción.");
  }
  return "dev_only_chat_session_secret_change_in_prod_v1";
}

export function signChatSession(session: ChatSession): string {
  const encoded = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  const sig = createHmac("sha256", getChatSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyChatSessionToken(token: string | undefined): ChatSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = createHmac("sha256", getChatSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ChatSession;
    if (
      !parsed ||
      typeof parsed.customerId !== "string" ||
      !parsed.customerId.startsWith("web:") ||
      typeof parsed.threadId !== "string" ||
      !parsed.threadId.startsWith("web:") ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Obtiene la sesión verificada desde la cookie HttpOnly o genera una nueva en servidor.
 * Nunca confía en customerId/threadId enviados en req.body.
 */
export function getOrCreateChatSession(request: Request): {
  session: ChatSession;
  isNew: boolean;
} {
  const cookieHeader = request.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${CHAT_COOKIE_NAME}=([^;]+)`));
  const existing = match ? verifyChatSessionToken(decodeURIComponent(match[1])) : null;

  if (existing) {
    return { session: existing, isNew: false };
  }

  const id = randomUUID();
  return {
    session: {
      customerId: `web:${id}`,
      threadId: `web:${id}`,
      // TTL sincronizado exactamente con maxAge de la cookie (24 horas)
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    },
    isNew: true,
  };
}
