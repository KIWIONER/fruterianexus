import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getUserAccountRepository } from "@/lib/repositories/user-account";
import {
  USER_COOKIE_NAME,
  hashUserPassword,
  signUserSessionToken,
  verifyUserPassword,
} from "@/lib/user-auth";

const AuthBodySchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("login"),
      email: z.string().trim().email().max(180),
      password: z.string().min(6).max(128),
    })
    .strict(),
  z
    .object({
      action: z.literal("register"),
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(180),
      password: z.string().min(8).max(128),
    })
    .strict(),
  z
    .object({
      action: z.literal("logout"),
    })
    .strict(),
]);

function attachUserCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(USER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`user-auth:${getClientIp(request)}`, 10, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Demasiados intentos. Espera un minuto." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = AuthBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos de acceso inválidos." }, { status: 400 });
  }

  if (parsed.data.action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(USER_COOKIE_NAME);
    return res;
  }

  const repo = getUserAccountRepository();

  if (parsed.data.action === "register") {
    const existing = await repo.findUserByEmail(parsed.data.email);
    if (existing) {
      return NextResponse.json(
        { error: "Ya existe una cuenta registrada con ese email." },
        { status: 409 }
      );
    }

    const user = await repo.createUser({
      email: parsed.data.email,
      name: parsed.data.name,
      passwordHash: hashUserPassword(parsed.data.password),
    });

    const token = signUserSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
    });

    return attachUserCookie(
      NextResponse.json({
        user: {
          email: user.email,
          name: user.name,
          defaultAddress: user.defaultAddress ?? null,
        },
      }),
      token
    );
  }

  const user = await repo.findUserByEmail(parsed.data.email);
  if (!user || !verifyUserPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json({ error: "Email o contraseña incorrectos." }, { status: 401 });
  }

  const token = signUserSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
  });

  return attachUserCookie(
    NextResponse.json({
      user: {
        email: user.email,
        name: user.name,
        defaultAddress: user.defaultAddress ?? null,
      },
    }),
    token
  );
}
