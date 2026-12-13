import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_COOKIE_NAME, signAdminSessionToken } from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const LoginSchema = z
  .object({
    email: z.string().trim().email(),
    password: z.string().min(1).max(128),
  })
  .strict();

function safeCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-login:${ip}`, 8, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Demasiados intentos de acceso. Inténtalo más tarde." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Credenciales inválidas." }, { status: 400 });
  }

  const isProd = process.env.NODE_ENV === "production";
  const rawEmail = process.env.ADMIN_EMAIL?.trim() || "";
  const rawPassword = process.env.ADMIN_PASSWORD?.trim() || "";

  if (isProd && (rawEmail.length === 0 || rawPassword.length < 16)) {
    return NextResponse.json(
      { error: "Servicio de autenticación temporalmente no disponible." },
      { status: 503 }
    );
  }

  const expectedEmail = rawEmail || "admin@fruterianexus.com";
  const expectedPassword = rawPassword || "nexus-admin-2026";

  const emailOk = safeCompare(parsed.data.email.toLowerCase(), expectedEmail.toLowerCase());
  const passOk = safeCompare(parsed.data.password, expectedPassword);

  if (!emailOk || !passOk) {
    console.warn("[admin-login] Intento fallido desde IP:", ip);
    return NextResponse.json({ error: "Credenciales inválidas." }, { status: 401 });
  }

  const token = signAdminSessionToken({
    userId: "admin-1",
    email: expectedEmail,
    role: "admin",
  });

  const response = NextResponse.json({
    ok: true,
    user: { email: expectedEmail, role: "admin" },
  });
  response.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}
