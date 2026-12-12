import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildStoreJsonLd } from "@/lib/seo-jsonld";
import sitemap from "@/app/sitemap";
import { getInventoryRepository } from "@/lib/repositories/inventory";
import { POST as chatPOST } from "@/app/api/agent/chat/route";

describe("SEO Técnico, JSON-LD y Contract/Fault Injection (Fase 6)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("genera JSON-LD válido (GroceryStore, Product y FAQPage)", async () => {
    const products = await getInventoryRepository().listActiveProducts();
    const { groceryStore, productSchemas, faqPage } = buildStoreJsonLd(products);

    expect(groceryStore["@type"]).toBe("GroceryStore");
    expect(groceryStore.name).toBe("Frutería Nexus");
    expect(productSchemas.length).toBeGreaterThan(0);
    expect(productSchemas[0]["@type"]).toBe("Product");
    expect(productSchemas[0].offers.priceCurrency).toBe("EUR");
    expect(faqPage["@type"]).toBe("FAQPage");
    expect(faqPage.mainEntity).toHaveLength(2);
  });

  it("genera sitemap.xml dinámico con la raíz y productos activos", async () => {
    const entries = await sitemap();
    expect(entries.length).toBeGreaterThan(10);
    expect(entries[0].url).toBe("https://fruterianexus.agencialquimia.com/");
  });

  it("Fault Injection: si agent-core hace timeout/cae, /api/agent/chat degrada de forma segura al inventario vivo", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED agent-core:8000"));

    const res = await chatPOST(
      new Request("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: "t-chaos-1",
          customerId: "c-chaos-1",
          text: "Manzana Roja",
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.run_id).toBe("local-fallback");
    expect(json.reply).toContain("Manzana Roja");
    expect(json.reply).toContain("1,50 €");
    expect(json.reply).not.toContain("ECONNREFUSED");
  });

  it("Chat inteligente responde preguntas naturales y genera acciones de carrito", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    const resPrice = await chatPOST(
      new Request("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.77" },
        body: JSON.stringify({
          threadId: "t-chat-1",
          customerId: "c-chat-1",
          text: "¿Cuánto cuesta el plátano?",
        }),
      })
    );
    const priceJson = await resPrice.json();
    expect(priceJson.reply).toContain("Plátano");
    expect(priceJson.reply).toContain("1,20 €");

    const resCart = await chatPOST(
      new Request("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.77" },
        body: JSON.stringify({
          threadId: "t-chat-1",
          customerId: "c-chat-1",
          text: "Ponme 2 kilos de manzana roja",
        }),
      })
    );
    const cartJson = await resCart.json();
    expect(cartJson.intent).toBe("cart_action");
    expect(cartJson.cartActions).toHaveLength(1);
    expect(cartJson.cartActions[0].productId).toBe("101");
    expect(cartJson.cartActions[0].quantity).toBe(2);
  });
});
