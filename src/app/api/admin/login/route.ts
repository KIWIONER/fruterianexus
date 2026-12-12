import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_COOKIE_NAME, signAdminSessionToken } from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const LoginSchema = z
  .object({
    email: z.string().trim().email(),
    password: z.string().min(4).max(128),
  })
  .strict();

export async function POST(request: Request) {
  const rl = checkRateLimit(`admin-login:${getClientIp(request)}`, 10, 5 * 60 * 1000);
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

  const expectedEmail = process.env.ADMIN_EMAIL || "admin@fruterianexus.com";
  const expectedPassword =
    process.env.ADMIN_PASSWORD ||
    (process.env.NODE_ENV === "production" ? "" : "nexus-admin-2026");

  if (!expectedPassword) {
    return NextResponse.json(
      { error: "Configuración de seguridad admin incompleta en producción." },
      { status: 500 }
    );
  }

  if (
    parsed.data.email.toLowerCase() !== expectedEmail.toLowerCase() ||
    parsed.data.password !== expectedPassword
  ) {
    return NextResponse.json({ error: "Email o contraseña incorrectos." }, { status: 401 });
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
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}
