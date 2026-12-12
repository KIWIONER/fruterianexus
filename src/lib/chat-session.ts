import { createHmac, randomUUID, timingSafeEqual } from "crypto";

export const CHAT_COOKIE_NAME = "fn_chat_session";

export interface ChatSession {
  readonly customerId: string;
  readonly threadId: string;
  readonly exp: number;
}

function getChatSecret(): string {
  const secret = process.env.CHAT_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta CHAT_SESSION_SECRET o ADMIN_SESSION_SECRET en producción.");
  }
  return process.env.STRIPE_SECRET_KEY || "dev_only_chat_session_secret_change_in_prod";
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
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
    },
    isNew: true,
  };
}
