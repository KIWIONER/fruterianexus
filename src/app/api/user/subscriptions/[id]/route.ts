import { NextResponse } from "next/server";
import { z } from "zod";
import { DELIVERY_DAYS, calculateSubscriptionBoxPriceCents } from "@/lib/pricing";
import { getInventoryRepository } from "@/lib/repositories/inventory";
import { getUserAccountRepository } from "@/lib/repositories/user-account";
import { UnauthorizedUserError, requireUserSession } from "@/lib/user-auth";

const SubscriptionIdSchema = z.string().trim().min(1).max(80);

const UpdateSubscriptionSchema = z
  .object({
    boxId: z.string().trim().min(1).max(64).optional(),
    householdSize: z.enum(["1-2", "3-4", "5+"]).optional(),
    deliveryDay: z.enum(DELIVERY_DAYS).optional(),
    status: z.enum(["active", "paused", "cancelled"]).optional(),
    shippingAddress: z
      .object({
        line1: z.string().trim().min(4).max(200),
        city: z.string().trim().min(2).max(100),
        zip: z.string().trim().regex(/^\d{5}$/, "Código postal inválido (5 dígitos)"),
      })
      .strict()
      .optional(),
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireUserSession(request);
    const rawParams = await context.params;
    const idParsed = SubscriptionIdSchema.safeParse(rawParams.id);
    if (!idParsed.success) {
      return NextResponse.json({ error: "ID de suscripción inválido." }, { status: 400 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }

    const parsed = UpdateSubscriptionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos de actualización inválidos." }, { status: 400 });
    }

    if (parsed.data.status === "cancelled") {
      const deleted = await getUserAccountRepository().deleteSubscription(
        idParsed.data,
        session.email
      );
      if (!deleted) {
        return NextResponse.json({ error: "Suscripción no encontrada." }, { status: 404 });
      }
      return NextResponse.json({ deleted: true, cancelledId: deleted.id, boxName: deleted.boxName });
    }

    const userRepo = getUserAccountRepository();
    const currentSubs = await userRepo.listSubscriptionsByEmail(session.email);
    const current = currentSubs.find((s) => s.id === idParsed.data);
    if (!current) {
      return NextResponse.json({ error: "Suscripción no encontrada." }, { status: 404 });
    }

    const targetBoxId = parsed.data.boxId ?? current.boxId;
    const targetHousehold = parsed.data.householdSize ?? current.householdSize;
    const targetBox = await getInventoryRepository().getProductById(targetBoxId);
    if (!targetBox || targetBox.category !== "cajas") {
      return NextResponse.json({ error: "Caja semanal no encontrada." }, { status: 404 });
    }

    const updated = await userRepo.updateSubscription(
      idParsed.data,
      session.email,
      {
        boxId: targetBox.id,
        boxName: targetBox.name,
        boxImage: targetBox.image,
        unitPriceCents: calculateSubscriptionBoxPriceCents(targetBox.priceCents, targetHousehold),
        householdSize: parsed.data.householdSize,
        deliveryDay: parsed.data.deliveryDay,
        status: parsed.data.status,
        shippingAddress: parsed.data.shippingAddress,
      }
    );

    if (!updated) {
      return NextResponse.json({ error: "Suscripción no encontrada." }, { status: 404 });
    }

    return NextResponse.json({ subscription: updated });
  } catch (err) {
    if (err instanceof UnauthorizedUserError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "No se pudo actualizar la suscripción." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireUserSession(request);
    const rawParams = await context.params;
    const idParsed = SubscriptionIdSchema.safeParse(rawParams.id);
    if (!idParsed.success) {
      return NextResponse.json({ error: "ID de suscripción inválido." }, { status: 400 });
    }

    const deleted = await getUserAccountRepository().deleteSubscription(
      idParsed.data,
      session.email
    );
    if (!deleted) {
      return NextResponse.json({ error: "Suscripción no encontrada." }, { status: 404 });
    }

    return NextResponse.json({
      deleted: true,
      cancelledId: deleted.id,
      boxName: deleted.boxName,
      message: `Suscripción a ${deleted.boxName} cancelada y eliminada.`,
    });
  } catch (err) {
    if (err instanceof UnauthorizedUserError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "No se pudo cancelar la suscripción." }, { status: 500 });
  }
}
