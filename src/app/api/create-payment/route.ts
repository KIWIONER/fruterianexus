import { NextResponse } from "next/server";
import {
  CreatePaymentRequestSchema,
  PricingValidationError,
  calculateLiveOrderTotal,
} from "@/lib/pricing";
import { getInventoryRepository } from "@/lib/repositories/inventory";
import { getUserAccountRepository } from "@/lib/repositories/user-account";
import { getStripeServer } from "@/lib/stripe";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const rl = checkRateLimit(`create-payment:${getClientIp(request)}`, 10, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Demasiados intentos de pago. Espera un minuto." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido en el cuerpo de la petición." }, { status: 400 });
  }

  const parsed = CreatePaymentRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos de pedido inválidos." }, { status: 400 });
  }

  try {
    const { items, customer, subscription } = parsed.data;
    const repo = getInventoryRepository();
    const { lineItems, totalCents } = await calculateLiveOrderTotal(items, repo, subscription);

    if (!Number.isInteger(totalCents) || totalCents < 50) {
      return NextResponse.json(
        { error: "El importe mínimo del pedido es de 0,50 €." },
        { status: 400 }
      );
    }

    // 1. Persistir pedido en estado pending_payment antes de abrir Stripe
    const order = await repo.createPendingOrder({
      customerName: customer.name,
      customerEmail: customer.email,
      shippingAddressLine1: customer.address_line1,
      shippingCity: customer.address_city,
      shippingZip: customer.address_zip,
      totalCents,
      items: lineItems.map((li) => ({
        productId: li.product.id,
        productName: li.product.name,
        unitPriceCents: li.product.priceCents,
        quantity: li.quantity,
        lineTotalCents: li.lineTotalCents,
      })),
    });

    const stripe = getStripeServer();
    const summary = lineItems
      .map((li) => `${li.product.name} x${li.quantity}`)
      .join(", ")
      .slice(0, 450);

    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: totalCents,
        currency: "eur",
        description: subscription
          ? `Suscripción Semanal (${subscription.deliveryDay}, ${subscription.householdSize} pers.) — ${customer.name}`
          : `Pedido Frutería Nexus — ${customer.name}`,
        receipt_email: customer.email,
        shipping: {
          name: customer.name,
          address: {
            line1: customer.address_line1,
            city: customer.address_city,
            postal_code: customer.address_zip,
            country: "ES",
          },
        },
        metadata: {
          order_id: order.id,
          items_summary: summary,
          items_count: String(lineItems.length),
          calculated_cents: String(totalCents),
          ...(subscription
            ? {
                subscription_household: subscription.householdSize,
                subscription_delivery_day: subscription.deliveryDay,
              }
            : {}),
        },
        automatic_payment_methods: {
          enabled: true,
        },
      },
      { idempotencyKey: order.id }
    );

    await repo.attachPaymentIntent(order.id, paymentIntent.id);

    if (subscription && customer.email) {
      const boxLine = lineItems.find((li) => li.product.category === "cajas") ?? lineItems[0];
      if (boxLine) {
        await getUserAccountRepository().createSubscription({
          userEmail: customer.email,
          boxId: boxLine.product.id,
          boxName: boxLine.product.name,
          boxImage: boxLine.product.image,
          unitPriceCents: boxLine.product.priceCents,
          householdSize: subscription.householdSize,
          deliveryDay: subscription.deliveryDay,
          shippingAddress: {
            line1: customer.address_line1,
            city: customer.address_city,
            zip: customer.address_zip,
          },
        });
      }
    }

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      amountCents: totalCents,
      paymentIntentId: paymentIntent.id,
      orderId: order.id,
    });
  } catch (error) {
    if (error instanceof PricingValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("[create-payment] Error:", error);
    return NextResponse.json(
      { error: "No se pudo iniciar el pago en este momento." },
      { status: 500 }
    );
  }
}
