import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserAccountRepository } from "@/lib/repositories/user-account";
import { UnauthorizedUserError, requireUserSession } from "@/lib/user-auth";

const AddressSchema = z
  .object({
    line1: z.string().trim().min(4).max(200),
    city: z.string().trim().min(2).max(100),
    zip: z.string().trim().regex(/^\d{5}$/, "Código postal inválido (5 dígitos)"),
  })
  .strict();

export async function PATCH(request: Request) {
  try {
    const session = await requireUserSession(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }

    const parsed = AddressSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dirección inválida." }, { status: 400 });
    }

    const updated = await getUserAccountRepository().updateUserAddress(session.email, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
    }

    return NextResponse.json({ defaultAddress: updated.defaultAddress });
  } catch (err) {
    if (err instanceof UnauthorizedUserError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "No se pudo actualizar la dirección." }, { status: 500 });
  }
}
