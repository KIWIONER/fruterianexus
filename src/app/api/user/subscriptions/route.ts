import { NextResponse } from "next/server";
import { z } from "zod";
import { DELIVERY_DAYS, calculateSubscriptionBoxPriceCents } from "@/lib/pricing";
import { getInventoryRepository } from "@/lib/repositories/inventory";
import { getUserAccountRepository } from "@/lib/repositories/user-account";
import { UnauthorizedUserError, requireUserSession } from "@/lib/user-auth";

const CreateSubscriptionSchema = z
  .object({
    boxId: z.string().trim().min(1).max(64),
    householdSize: z.enum(["1-2", "3-4", "5+"]),
    deliveryDay: z.enum(DELIVERY_DAYS),
    shippingAddress: z
      .object({
        line1: z.string().trim().min(4).max(200),
        city: z.string().trim().min(2).max(100),
        zip: z.string().trim().regex(/^\d{5}$/, "Código postal inválido (5 dígitos)"),
      })
      .strict(),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const session = await requireUserSession(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }

    const parsed = CreateSubscriptionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos de suscripción inválidos." }, { status: 400 });
    }

    const box = await getInventoryRepository().getProductById(parsed.data.boxId);
    if (!box || box.category !== "cajas") {
      return NextResponse.json({ error: "Caja semanal no encontrada." }, { status: 404 });
    }

    const userRepo = getUserAccountRepository();
    const subscription = await userRepo.createSubscription({
      userEmail: session.email,
      boxId: box.id,
      boxName: box.name,
      boxImage: box.image,
      unitPriceCents: calculateSubscriptionBoxPriceCents(
        box.priceCents,
        parsed.data.householdSize
      ),
      householdSize: parsed.data.householdSize,
      deliveryDay: parsed.data.deliveryDay,
      shippingAddress: parsed.data.shippingAddress,
    });

    await userRepo.updateUserAddress(session.email, parsed.data.shippingAddress);

    return NextResponse.json({ subscription }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedUserError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "No se pudo crear la suscripción." }, { status: 500 });
  }
}
