import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ForbiddenAdminError,
  UnauthorizedAdminError,
  requireAdminSession,
} from "@/lib/admin-auth";
import { updateProductAsAdmin } from "@/lib/repositories/admin";

const ProductIdSchema = z.string().trim().min(1).max(120);

const PatchProductSchema = z
  .object({
    priceCents: z.number().int().positive().max(1_000_000).optional(),
    stockQty: z.number().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.priceCents !== undefined ||
      data.stockQty !== undefined ||
      data.isActive !== undefined,
    { message: "Debe enviarse al menos un campo a actualizar." }
  );

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession(request);
    const { id: rawId } = await context.params;
    const parsedId = ProductIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      return NextResponse.json({ error: "ID de producto inválido." }, { status: 400 });
    }
    const id = parsedId.data;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }

    const parsed = PatchProductSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos de producto inválidos." }, { status: 400 });
    }

    const result = await updateProductAsAdmin({
      productId: id,
      priceCents: parsed.data.priceCents,
      stockQty: parsed.data.stockQty,
      isActive: parsed.data.isActive,
      actorId: session.userId,
      actorEmail: session.email,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof UnauthorizedAdminError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenAdminError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error("[admin/products] Error:", error);
    return NextResponse.json({ error: "No se pudo actualizar el producto." }, { status: 500 });
  }
}
