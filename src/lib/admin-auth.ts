import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export type AdminRole = "admin" | "staff";

export interface AdminSession {
  readonly userId: string;
  readonly email: string;
  readonly role: AdminRole;
  readonly exp: number;
}

export const ADMIN_COOKIE_NAME = "fn_admin_session";

function getSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (secret) {
    if (process.env.NODE_ENV === "production" && secret.length < 32) {
      throw new Error("ADMIN_SESSION_SECRET debe tener al menos 32 caracteres en producción.");
    }
    return createHmac("sha256", secret).update("admin:v1").digest("hex");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta ADMIN_SESSION_SECRET obligatorio en producción.");
  }
  return "dev_only_admin_session_secret_change_in_prod_v1";
}

export function signAdminSessionToken(session: Omit<AdminSession, "exp">, ttlSeconds = 60 * 60 * 8): string {
  const payload: AdminSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as AdminSession;
    if (
      !parsed ||
      typeof parsed.userId !== "string" ||
      (parsed.role !== "admin" && parsed.role !== "staff") ||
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

export class UnauthorizedAdminError extends Error {
  constructor(message = "Sesión de administrador requerida.") {
    super(message);
    this.name = "UnauthorizedAdminError";
  }
}

export class ForbiddenAdminError extends Error {
  constructor(message = "Permisos insuficientes para esta operación.") {
    super(message);
    this.name = "ForbiddenAdminError";
  }
}

/**
 * Verifica sesión admin desde Request (cabecera Cookie o Authorization Bearer) o Next cookies().
 * Regla Default-Deny: nunca confía en middleware únicamente.
 */
export async function requireAdminSession(
  request?: Request,
  allowedRoles: readonly AdminRole[] = ["admin", "staff"]
): Promise<AdminSession> {
  let token: string | undefined;

  if (request) {
    const cookieHeader = request.headers.get("cookie") || "";
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${ADMIN_COOKIE_NAME}=([^;]+)`));
    if (match) {
      token = decodeURIComponent(match[1]);
    }
  } else {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    } catch {
      token = undefined;
    }
  }

  const session = verifyAdminSessionToken(token);
  if (!session) {
    throw new UnauthorizedAdminError();
  }
  if (!allowedRoles.includes(session.role)) {
    throw new ForbiddenAdminError();
  }
  return session;
}
