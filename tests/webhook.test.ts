import { describe, it, expect, beforeEach } from "vitest";
import Stripe from "stripe";
import { POST } from "@/app/api/webhooks/stripe/route";
import { resetProcessedStripeEventsForTests } from "@/lib/stripe";

describe("Webhook de Stripe Verificado e Idempotente", () => {
  const testSecret = "whsec_test_secret_fruteria_nexus_12345";

  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy_key_for_unit_tests";
    process.env.STRIPE_WEBHOOK_SECRET = testSecret;
    resetProcessedStripeEventsForTests();
  });

  it("rechaza petición sin cabecera stripe-signature con 400", async () => {
    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify({ id: "evt_missing_sig" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("rechaza firma HMAC inválida con 400", async () => {
    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=12345,v1=invalidsignature" },
      body: JSON.stringify({ id: "evt_invalid_sig" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("acepta evento firmado válido y previene reprocesamiento idempotente", async () => {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    const payload = JSON.stringify({
      id: "evt_valid_12345",
      object: "event",
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: "pi_test_999",
          object: "payment_intent",
          amount: 2790,
          currency: "eur",
        },
      },
    });

    const header = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: testSecret,
    });

    const res1 = await POST(
      new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": header },
        body: payload,
      })
    );
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1).toEqual({ received: true, duplicate: false });

    // Replay del mismo evento
    const res2 = await POST(
      new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": header },
        body: payload,
      })
    );
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2).toEqual({ received: true, duplicate: true });
  });
});
