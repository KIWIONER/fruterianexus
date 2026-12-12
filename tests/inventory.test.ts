import { describe, it, expect, beforeEach } from "vitest";
import Stripe from "stripe";
import {
  InsufficientStockError,
  getInMemoryRepositoryForTests,
} from "@/lib/repositories/inventory";
import { calculateLiveOrderTotal, PricingValidationError } from "@/lib/pricing";
import { POST as webhookPOST } from "@/app/api/webhooks/stripe/route";
import { resetProcessedStripeEventsForTests } from "@/lib/stripe";

describe("Inventario Transaccional, Concurrencia e Idempotencia (Fase 2)", () => {
  const repo = getInMemoryRepositoryForTests();
  const testSecret = "whsec_test_secret_fruteria_fase2";

  beforeEach(() => {
    repo.reset(10);
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy_key_for_unit_tests";
    process.env.STRIPE_WEBHOOK_SECRET = testSecret;
    delete process.env.MONGODB_URI;
    delete process.env.MONGODB_DB_NAME;
    resetProcessedStripeEventsForTests();
  });

  it("descuenta stock atómicamente y actualiza estadísticas del cliente (CRM)", async () => {
    const calc = await calculateLiveOrderTotal(
      [
        { productId: "101", quantity: 3 },
        { productId: "102", quantity: 2 },
      ],
      repo
    );

    const order = await repo.createPendingOrder({
      customerName: "Carlos Ruiz",
      customerEmail: "carlos@ejemplo.com",
      shippingAddressLine1: "Av. América 10",
      shippingCity: "Madrid",
      shippingZip: "28002",
      totalCents: calc.totalCents,
      items: calc.lineItems.map((li) => ({
        productId: li.product.id,
        productName: li.product.name,
        unitPriceCents: li.product.priceCents,
        quantity: li.quantity,
        lineTotalCents: li.lineTotalCents,
      })),
    });

    const res = await repo.confirmOrderAndDecrementStock({
      eventId: "evt_001",
      eventType: "payment_intent.succeeded",
      orderId: order.id,
      paymentIntentId: "pi_001",
    });

    expect(res).toEqual({ applied: true, duplicate: false, orderId: order.id });
    expect((await repo.getProductById("101"))?.stockQty).toBe(7);
    expect((await repo.getProductById("102"))?.stockQty).toBe(8);
    expect(repo.getOrderForTest(order.id)?.status).toBe("paid");
    expect(repo.getCustomerStatsForTest("carlos@ejemplo.com")).toEqual({
      ordersCount: 1,
      totalSpentCents: calc.totalCents,
    });
  });

  it("hace rollback completo si el segundo ítem no tiene stock suficiente", async () => {
    repo.setStockForTest("101", 10);
    repo.setStockForTest("102", 1);

    const order = await repo.createPendingOrder({
      customerName: "Ana López",
      shippingAddressLine1: "Calle Sol 5",
      shippingCity: "Sevilla",
      shippingZip: "41001",
      totalCents: 690,
      items: [
        {
          productId: "101",
          productName: "Manzana Roja",
          unitPriceCents: 150,
          quantity: 3,
          lineTotalCents: 450,
        },
        {
          productId: "102",
          productName: "Plátano",
          unitPriceCents: 120,
          quantity: 2, // solo hay 1
          lineTotalCents: 240,
        },
      ],
    });

    await expect(
      repo.confirmOrderAndDecrementStock({
        eventId: "evt_rollback",
        eventType: "payment_intent.succeeded",
        orderId: order.id,
        paymentIntentId: "pi_rollback",
      })
    ).rejects.toThrow(InsufficientStockError);

    // El primer producto NO debe haberse descontado
    expect((await repo.getProductById("101"))?.stockQty).toBe(10);
    expect(repo.getOrderForTest(order.id)?.status).toBe("pending_payment");
  });

  it("resuelve condición de carrera: 2 pedidos simultáneos por la última unidad -> exactamente 1 éxito", async () => {
    repo.setStockForTest("101", 1);

    const orderA = await repo.createPendingOrder({
      customerName: "Cliente A",
      shippingAddressLine1: "Calle A 1",
      shippingCity: "Madrid",
      shippingZip: "28001",
      totalCents: 150,
      items: [
        {
          productId: "101",
          productName: "Manzana Roja",
          unitPriceCents: 150,
          quantity: 1,
          lineTotalCents: 150,
        },
      ],
    });

    const orderB = await repo.createPendingOrder({
      customerName: "Cliente B",
      shippingAddressLine1: "Calle B 2",
      shippingCity: "Madrid",
      shippingZip: "28001",
      totalCents: 150,
      items: [
        {
          productId: "101",
          productName: "Manzana Roja",
          unitPriceCents: 150,
          quantity: 1,
          lineTotalCents: 150,
        },
      ],
    });

    const results = await Promise.allSettled([
      repo.confirmOrderAndDecrementStock({
        eventId: "evt_race_a",
        eventType: "payment_intent.succeeded",
        orderId: orderA.id,
        paymentIntentId: "pi_race_a",
      }),
      repo.confirmOrderAndDecrementStock({
        eventId: "evt_race_b",
        eventType: "payment_intent.succeeded",
        orderId: orderB.id,
        paymentIntentId: "pi_race_b",
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((await repo.getProductById("101"))?.stockQty).toBe(0);
  });

  it("rechaza crear pedido si el stock vivo en BD es insuficiente", async () => {
    repo.setStockForTest("101", 2);
    await expect(
      calculateLiveOrderTotal([{ productId: "101", quantity: 3 }], repo)
    ).rejects.toThrow(PricingValidationError);
  });

  it("webhook Stripe confirma pedido en BD y evita doble descuento en replay", async () => {
    repo.setStockForTest("101", 5);
    const order = await repo.createPendingOrder({
      customerName: "Elena",
      customerEmail: "elena@ejemplo.com",
      shippingAddressLine1: "Calle Mayor 3",
      shippingCity: "Valencia",
      shippingZip: "46001",
      totalCents: 300,
      items: [
        {
          productId: "101",
          productName: "Manzana Roja",
          unitPriceCents: 150,
          quantity: 2,
          lineTotalCents: 300,
        },
      ],
    });

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    const payload = JSON.stringify({
      id: "evt_db_webhook_1",
      object: "event",
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: "pi_db_1",
          object: "payment_intent",
          amount: 300,
          currency: "eur",
          metadata: { order_id: order.id },
        },
      },
    });
    const header = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: testSecret,
    });

    const res1 = await webhookPOST(
      new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": header },
        body: payload,
      })
    );
    expect(res1.status).toBe(200);
    expect((await repo.getProductById("101"))?.stockQty).toBe(3);

    // Replay del mismo webhook
    const res2 = await webhookPOST(
      new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": header },
        body: payload,
      })
    );
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual({ received: true, duplicate: true });
    expect((await repo.getProductById("101"))?.stockQty).toBe(3);
  });
});
