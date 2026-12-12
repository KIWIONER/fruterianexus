import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  ADMIN_COOKIE_NAME,
  signAdminSessionToken,
} from "@/lib/admin-auth";
import { getInMemoryRepositoryForTests } from "@/lib/repositories/inventory";
import {
  clearAuditLogsForTests,
  getAuditLogsForAdmin,
} from "@/lib/repositories/admin";
import { GET as overviewGET } from "@/app/api/admin/overview/route";
import { PATCH as orderPATCH } from "@/app/api/admin/orders/[id]/route";
import { PATCH as productPATCH } from "@/app/api/admin/products/[id]/route";

describe("Panel Admin RBAC, Transiciones de Pedido y Sincronización (Fase 4)", () => {
  const repo = getInMemoryRepositoryForTests();

  beforeEach(() => {
    repo.reset(20);
    clearAuditLogsForTests();
    delete process.env.AGENT_CORE_URL;
    vi.restoreAllMocks();
  });

  function adminCookieHeader() {
    const token = signAdminSessionToken({
      userId: "admin-1",
      email: "admin@fruterianexus.com",
      role: "admin",
    });
    return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`;
  }

  it("bloquea peticiones sin sesión o con cookie manipulada (401 Default-Deny)", async () => {
    const res1 = await overviewGET(new Request("http://localhost:3000/api/admin/overview"));
    expect(res1.status).toBe(401);

    const res2 = await productPATCH(
      new Request("http://localhost:3000/api/admin/products/101", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: `${ADMIN_COOKIE_NAME}=fake.signature`,
        },
        body: JSON.stringify({ stockQty: 99 }),
      }),
      { params: Promise.resolve({ id: "101" }) }
    );
    expect(res2.status).toBe(401);
  });

  it("valida transiciones de estado de pedido y rechaza saltos inválidos", async () => {
    const order = await repo.createPendingOrder({
      customerName: "Laura",
      shippingAddressLine1: "Calle Paz 4",
      shippingCity: "Madrid",
      shippingZip: "28004",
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

    // Salto inválido: pending_payment -> delivered -> 400
    const badRes = await orderPATCH(
      new Request(`http://localhost:3000/api/admin/orders/${order.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: adminCookieHeader(),
        },
        body: JSON.stringify({ status: "delivered" }),
      }),
      { params: Promise.resolve({ id: order.id }) }
    );
    expect(badRes.status).toBe(400);

    // Transición válida: pending_payment -> paid -> preparing
    await repo.confirmOrderAndDecrementStock({
      eventId: "evt_adm_1",
      eventType: "payment_intent.succeeded",
      orderId: order.id,
      paymentIntentId: "pi_adm_1",
    });

    const okRes = await orderPATCH(
      new Request(`http://localhost:3000/api/admin/orders/${order.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: adminCookieHeader(),
        },
        body: JSON.stringify({ status: "preparing" }),
      }),
      { params: Promise.resolve({ id: order.id }) }
    );
    expect(okRes.status).toBe(200);
    expect(repo.getOrderForTest(order.id)?.status).toBe("preparing");
    expect(getAuditLogsForAdmin()).toHaveLength(1);
    expect(getAuditLogsForAdmin()[0].action).toBe("status_change");
  });

  it("actualiza catálogo/stock, registra audit_log y dispara sincronización Qdrant", async () => {
    process.env.AGENT_CORE_URL = "http://127.0.0.1:8000";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ indexed_points: 71 }), { status: 200 }));

    const res = await productPATCH(
      new Request("http://localhost:3000/api/admin/products/101", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: adminCookieHeader(),
        },
        body: JSON.stringify({ priceCents: 185, stockQty: 42 }),
      }),
      { params: Promise.resolve({ id: "101" }) }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.product.priceCents).toBe(185);
    expect(json.product.stockQty).toBe(42);
    expect(json.sync.qdrantSynced).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://127.0.0.1:8000/api/agent/index",
      expect.objectContaining({ method: "POST" })
    );
    expect(getAuditLogsForAdmin()[0].entityType).toBe("product");
  });
});
