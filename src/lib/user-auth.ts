import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export interface UserSession {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly exp: number;
}

export const USER_COOKIE_NAME = "fn_user_session";

function getUserSessionSecret(): string {
  const secret = process.env.USER_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET;
  if (secret) {
    if (process.env.NODE_ENV === "production" && secret.length < 32) {
      throw new Error("USER_SESSION_SECRET debe tener al menos 32 caracteres en producción.");
    }
    return createHmac("sha256", secret).update("user:v1").digest("hex");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta USER_SESSION_SECRET obligatorio en producción.");
  }
  return "dev_only_user_session_secret_change_in_prod_v1";
}

export function hashUserPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyUserPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function signUserSessionToken(
  session: Omit<UserSession, "exp">,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const payload: UserSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getUserSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyUserSessionToken(token: string | undefined): UserSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = createHmac("sha256", getUserSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as UserSession;
    if (
      !parsed ||
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.name !== "string" ||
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

export class UnauthorizedUserError extends Error {
  constructor(message = "Inicia sesión para acceder a tu cuenta.") {
    super(message);
    this.name = "UnauthorizedUserError";
  }
}

export async function requireUserSession(request?: Request): Promise<UserSession> {
  let token: string | undefined;

  if (request) {
    const cookieHeader = request.headers.get("cookie") || "";
    const match = cookieHeader
      .split(";")
      .map((p) => p.trim())
      .find((p) => p.startsWith(`${USER_COOKIE_NAME}=`));
    if (match) {
      token = decodeURIComponent(match.slice(USER_COOKIE_NAME.length + 1));
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(USER_COOKIE_NAME)?.value;
  }

  const session = verifyUserSessionToken(token);
  if (!session) {
    throw new UnauthorizedUserError();
  }
  return session;
}
