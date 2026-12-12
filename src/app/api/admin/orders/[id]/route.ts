import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ForbiddenAdminError,
  UnauthorizedAdminError,
  requireAdminSession,
} from "@/lib/admin-auth";
import {
  InvalidOrderTransitionError,
  transitionOrderStatusAsAdmin,
} from "@/lib/repositories/admin";

const PatchOrderSchema = z
  .object({
    status: z.enum([
      "draft",
      "pending_payment",
      "paid",
      "preparing",
      "out_for_delivery",
      "delivered",
      "cancelled",
      "refunded",
    ]),
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession(request);
    const { id } = await context.params;

    const rawBody = await request.json();
    const parsed = PatchOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Estado de pedido inválido." }, { status: 400 });
    }

    const updated = await transitionOrderStatusAsAdmin({
      orderId: id,
      nextStatus: parsed.data.status,
      actorId: session.userId,
      actorEmail: session.email,
    });

    return NextResponse.json({ order: updated });
  } catch (error) {
    if (error instanceof UnauthorizedAdminError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenAdminError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof InvalidOrderTransitionError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("[admin/orders] Error:", error);
    return NextResponse.json({ error: "No se pudo actualizar el pedido." }, { status: 500 });
  }
}
