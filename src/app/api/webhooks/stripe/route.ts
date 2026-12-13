import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import {
  InsufficientStockError,
  getInventoryRepository,
} from "@/lib/repositories/inventory";
import {
  getStripeServer,
  hasProcessedStripeEvent,
  markStripeEventProcessed,
} from "@/lib/stripe";

function safeRevalidateCatalog(): void {
  try {
    revalidateTag("catalog", "max");
  } catch {
    // Fuera de contexto de petición Next.js (ej. tests Vitest)
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Falta cabecera stripe-signature." }, { status: 400 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[stripe-webhook] STRIPE_WEBHOOK_SECRET no configurado.");
    return NextResponse.json({ error: "Configuración de webhook incompleta." }, { status: 500 });
  }

  const rawBody = await request.text();
  let event: Stripe.Event;

  try {
    const stripe = getStripeServer();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Firma inválida";
    console.warn("[stripe-webhook] Firma rechazada:", message);
    return NextResponse.json({ error: "Firma de webhook inválida." }, { status: 400 });
  }

  // Idempotencia rápida (en BD también se verifica dentro de la transacción atómica)
  if (hasProcessedStripeEvent(event.id)) {
    return NextResponse.json({ received: true, duplicate: true }, { status: 200 });
  }

  const repo = getInventoryRepository();

  try {
    switch (event.type) {
      case "payment_intent.succeeded": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const orderId = pi.metadata?.order_id;

        // Verificador 5: comprobar amount_received === expected_amount_cents
        const receivedCents =
          typeof pi.amount_received === "number" ? pi.amount_received : pi.amount;
        const metaExpected = pi.metadata?.calculated_cents
          ? Number.parseInt(pi.metadata.calculated_cents, 10)
          : pi.amount;

        if (!Number.isFinite(metaExpected) || receivedCents !== metaExpected || receivedCents <= 0) {
          console.error(
            `[stripe-webhook] Anomalía de importe en ${pi.id}: received=${receivedCents}, expected=${metaExpected}`
          );
          return NextResponse.json(
            { error: "Anomalía de importe: amount_received no coincide con expected_amount_cents." },
            { status: 400 }
          );
        }

        if (orderId) {
          const result = await repo.confirmOrderAndDecrementStock({
            eventId: event.id,
            eventType: event.type,
            orderId,
            paymentIntentId: pi.id,
          });
          safeRevalidateCatalog();
          markStripeEventProcessed(event.id);
          return NextResponse.json(
            { received: true, duplicate: result.duplicate },
            { status: 200 }
          );
        }

        console.info(
          `[stripe-webhook] Pago confirmado: ${pi.id} (${pi.amount} ${pi.currency.toUpperCase()})`
        );
        break;
      }
      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const orderId = pi.metadata?.order_id;
        if (orderId) {
          await repo.markOrderPaymentFailed(orderId);
        }
        console.warn(`[stripe-webhook] Pago fallido: ${pi.id}`);
        break;
      }
      default: {
        console.info(`[stripe-webhook] Evento ignorado: ${event.type}`);
      }
    }

    markStripeEventProcessed(event.id);
    return NextResponse.json({ received: true, duplicate: false }, { status: 200 });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      console.error("[stripe-webhook] Rotura de stock al confirmar pago:", error.message);
      return NextResponse.json(
        { error: "Stock insuficiente al confirmar pedido." },
        { status: 409 }
      );
    }
    console.error("[stripe-webhook] Error procesando evento:", error);
    return NextResponse.json({ error: "Error interno procesando webhook." }, { status: 500 });
  }
}
