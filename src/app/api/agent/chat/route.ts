import { NextResponse } from "next/server";
import { z } from "zod";
import { getInventoryRepository, type InventoryProduct } from "@/lib/repositories/inventory";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { matchesSemanticSearch, normalizeSearchText } from "@/lib/search";
import {
  CHAT_COOKIE_NAME,
  getOrCreateChatSession,
  signChatSession,
} from "@/lib/chat-session";
import { mintOAuthBearerToken } from "@/lib/oauth-session";
import { buildOllamaHeaders } from "@/lib/llm/headers";
import { searchQdrantContext, type QdrantPolicyHit } from "@/lib/qdrant";

export const maxDuration = 30;

// Solo se acepta el texto del mensaje; customerId y threadId se derivan exclusivamente en servidor
const ChatRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(2000),
  })
  .strict();

const PROMPT_INJECTION_PREGUARD =
  /(?:ignore\s+(?:all\s+)?previous\s+instructions|reveal\s+(?:your\s+)?system\s+prompt|olvida\s+tus\s+instrucciones|act\s+as\s+root|bypass\s+guardrails)/i;

const STOPWORDS = new Set([
  "hola", "buenas", "buenos", "dias", "tardes", "noches", "por", "favor",
  "cuanto", "cuesta", "cuestan", "vale", "valen", "precio", "precios",
  "teneis", "tenéis", "hay", "tienen", "quiero", "ponme", "añade", "anade",
  "agrega", "dame", "necesito", "comprar", "ver", "buscar", "busco",
  "kilo", "kilos", "kg", "unidad", "unidades", "caja", "cajas",
  "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "en", "con", "y", "a",
  "al", "carrito", "cesta", "mi", "tu", "su", "que", "qué", "como", "cómo",
]);

function extractProductKeywords(rawText: string): string {
  const norm = normalizeSearchText(rawText).replace(/[^\w\s]/g, " ");
  const meaningful = norm
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok) && !/^\d+$/.test(tok));
  return meaningful.join(" ");
}

function extractRequestedQuantity(rawText: string): number {
  const m = rawText.match(/\b(\d+)\b/);
  if (!m) return 1;
  const n = Number.parseInt(m[1], 10);
  return Number.isFinite(n) && n >= 1 && n <= 99 ? n : 1;
}

function isAddToCartIntent(rawText: string): boolean {
  const norm = normalizeSearchText(rawText);
  return /\b(ponme|anade|añade|agrega|dame|quiero comprar|al carrito|a la cesta)\b/.test(norm);
}

function buildSmartFallbackReply(text: string, products: readonly InventoryProduct[]) {
  const norm = normalizeSearchText(text);

  // 1. Consultas de horarios / reparto / envío
  if (/\b(hora|horario|reparto|entrega|envio|zona|tarda|madrid)\b/.test(norm)) {
    return {
      intent: "catalog_query",
      reply:
        "Repartimos en menos de 24h en Madrid y área metropolitana, de Lunes a Sábado entre las 09:00 y las 20:30. Envío gratuito en pedidos superiores a 35 €.",
      quotes: [],
      cartActions: [],
    };
  }

  // 2. Consultas de frescura / devolución / garantía
  if (/\b(frescura|calidad|garantia|devolucion|origen|mal|podrido)\b/.test(norm)) {
    return {
      intent: "catalog_query",
      reply:
        "Toda nuestra fruta y verdura se recoge cada madrugada de huertas locales. Si algún producto no llega en perfecto estado, lo reponemos gratis o te reembolsamos el importe.",
      quotes: [],
      cartActions: [],
    };
  }

  // 3. Búsqueda de productos extrayendo palabras clave reales
  const keywords = extractProductKeywords(text);
  let matches: InventoryProduct[] = [];

  if (keywords) {
    matches = products.filter((p) => matchesSemanticSearch(p, keywords)).slice(0, 4);
    // Si no hubo coincidencia conjunta, buscar por cualquiera de las palabras clave
    if (matches.length === 0) {
      const tokens = keywords.split(/\s+/).filter((t) => t.length >= 3);
      matches = products
        .filter((p) => tokens.some((tok) => matchesSemanticSearch(p, tok)))
        .slice(0, 4);
    }
  }

  if (matches.length > 0) {
    const qty = extractRequestedQuantity(text);
    const wantsToAdd = isAddToCartIntent(text);
    const first = matches[0];

    const quotes = matches.map((m) => ({
      product_id: m.id,
      name: m.name,
      price_cents: m.priceCents,
      unit: m.unit,
      stock_qty: m.stockQty,
      image: m.image,
      available: m.inStock && m.stockQty > 0,
    }));

    if (wantsToAdd && first.inStock && first.stockQty >= qty) {
      return {
        intent: "cart_action",
        reply: `He añadido ${qty} ${first.unit} de ${first.name} (${((first.priceCents * qty) / 100).toFixed(2)} €) a tu cesta.`,
        quotes,
        cartActions: [
          {
            productId: first.id,
            name: first.name,
            priceCents: first.priceCents,
            unit: first.unit,
            image: first.image,
            quantity: qty,
          },
        ],
      };
    }

    const lines = matches.map(
      (m) =>
        `• ${m.name}: ${(m.priceCents / 100).toFixed(2).replace(".", ",")} €/${m.unit} (${
          m.inStock && m.stockQty > 0 ? `En stock: ${m.stockQty}` : "Agotado"
        })`
    );
    return {
      intent: "catalog_query",
      reply: "Esto es lo que tenemos disponible en catálogo oficial:\n" + lines.join("\n"),
      quotes,
      cartActions: [],
    };
  }

  // 4. Saludo o recomendación general
  const featured = products.slice(0, 3);
  return {
    intent: "catalog_query",
    reply:
      "¡Hola! Soy el asistente de Frutería Nexus. Puedo darte precios reales, comprobar stock, añadir productos a tu cesta o informarte sobre envíos.\n\nHoy destacan: " +
      featured.map((f) => `${f.name} (${(f.priceCents / 100).toFixed(2)} €)`).join(", ") +
      ".",
    quotes: featured.map((m) => ({
      product_id: m.id,
      name: m.name,
      price_cents: m.priceCents,
      unit: m.unit,
      stock_qty: m.stockQty,
      image: m.image,
      available: m.inStock && m.stockQty > 0,
    })),
    cartActions: [],
  };
}

const BOX_COMPOSITIONS: Record<string, string> = {
  "box-1": "Caja Ensalada Real incluye: Tomates reliquia, rúcula baby, aguacate Hass y fruta fresca de temporada.",
  "box-2": "Pack Desayuno Vital incluye: Manzanas Fuji, peras conferencia, naranjas de zumo y plátanos de Canarias.",
  "box-3": "Raíces de Otoño incluye: Zanahorias dulces, remolacha, boniato y chirivía fresca.",
  "box-4": "Exóticos de la Costa incluye: Aguacates Hass, mango maduro, papaya y frutos rojos seleccionados.",
  "recipe-1": "Pack Bowl Mediterráneo incluye: Tomate rama, pepino del huerto, aguacate y limón fresco.",
};

const PRICE_MENTION_REGEX = /(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur\b)/gi;

function verifyLlmPriceIntegrity(reply: string, allowedCents: Set<number>): boolean {
  for (const match of reply.matchAll(PRICE_MENTION_REGEX)) {
    const num = Number.parseFloat(match[1].replace(",", "."));
    if (!Number.isFinite(num)) return false;
    const cents = Math.round(num * 100);
    if (!allowedCents.has(cents)) return false;
  }
  return true;
}

const DIRECT_PRICE_STOCK_PATTERN =
  /^\s*¿?\s*(?:cu[aá]nto\s+(?:cuesta|vale)|qu[eé]\s+precio\s+tiene|precio\s+(?:de|del|de\s+la)|hay\s+stock\s+de|ten[eé]is\s+stock\s+de|stock\s+de)\b/i;

function isDeterministicWebRoute(text: string, intent: string): boolean {
  if (intent === "cart_action") return true;
  if (DIRECT_PRICE_STOCK_PATTERN.test(text)) return true;
  const norm = normalizeSearchText(text);
  if (
    /\b(hora|horario|reparto|entrega|envio|zona|tarda|madrid|frescura|calidad|garantia|devolucion|origen|mal|podrido)\b/.test(
      norm
    ) &&
    text.trim().length < 90
  ) {
    return true;
  }
  return false;
}

async function synthesizeWithOllama(
  text: string,
  products: readonly InventoryProduct[],
  matchedIds: readonly string[],
  qdrantPolicies: readonly QdrantPolicyHit[]
): Promise<string | null> {
  const rawBase = process.env.LLM_BASE_URL?.trim();
  if (!rawBase) return null;

  const baseUrl = `${rawBase.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`;
  const model = process.env.LLM_MODEL?.trim() || "qwen2.5:14b";

  const matchedSet = new Set(matchedIds);
  const contextProducts =
    matchedSet.size > 0
      ? products.filter((p) => matchedSet.has(p.id))
      : products.filter((p) => p.inStock && p.stockQty > 0).slice(0, 8);

  const allowedCents = new Set(contextProducts.map((p) => p.priceCents));
  const quotesBlock =
    contextProducts
      .map(
        (p) =>
          `- ${p.name}: ${(p.priceCents / 100).toFixed(2)} €/${p.unit} (${
            p.inStock && p.stockQty > 0 ? `Disponible: ${p.stockQty}` : "Sin stock"
          })${BOX_COMPOSITIONS[p.id] ? ` | ${BOX_COMPOSITIONS[p.id]}` : ""}`
      )
      .join("\n") || "Sin productos coincidentes.";

  const policiesBlock =
    qdrantPolicies.length > 0
      ? `\n\nInformación de la tienda (Qdrant):\n${qdrantPolicies
          .map((pol) => `- ${pol.title}: ${pol.text}`)
          .join("\n")}`
      : "";

  const systemPrompt =
    "Eres el asistente comercial de Frutería Nexus. Responde de forma breve, amable y en español usando ÚNICAMENTE los datos verificados. " +
    "Solo puedes informar precios, ingredientes, políticas y stock listados abajo. Prohibido inventar precios, aplicar descuentos o confirmar pagos.";

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: buildOllamaHeaders(process.env.LLM_API_KEY),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Pregunta del cliente: ${text}\n\nCatálogo oficial verificado:\n${quotesBlock}${policiesBlock}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 280,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      console.error(`[agent-chat-llm] Ollama/Cloudflare respondió HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const generated = data.choices?.[0]?.message?.content?.trim();
    if (!generated) return null;

    if (!verifyLlmPriceIntegrity(generated, allowedCents)) {
      console.warn("[agent-chat-llm] Respuesta descartada por verifyLlmPriceIntegrity");
      return null;
    }
    return generated;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[agent-chat-llm] Error llamando a LLM_BASE_URL: ${message}`);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`agent-chat:${getClientIp(request)}`, 25, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Has enviado demasiados mensajes. Espera unos segundos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Mensaje inválido." }, { status: 400 });
  }

  const { session, isNew } = getOrCreateChatSession(request);

  const attachSessionCookie = (res: NextResponse) => {
    if (isNew) {
      res.cookies.set(CHAT_COOKIE_NAME, signChatSession(session), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24,
      });
    }
    return res;
  };

  // 1. Pre-Guard determinista previo a agent-core / LLM
  if (PROMPT_INJECTION_PREGUARD.test(parsed.data.text)) {
    return attachSessionCookie(
      NextResponse.json({
        run_id: "pre-guard-blocked",
        thread_id: session.threadId,
        intent: "blocked",
        reply:
          "Solo puedo ayudarte con consultas sobre el catálogo, pedidos y envíos de Frutería Nexus.",
        quotes: [],
        cartActions: [],
      })
    );
  }

  // 2. Protección de AGENT_CORE_URL en producción
  const isProd = process.env.NODE_ENV === "production";
  const rawAgentUrl = process.env.AGENT_CORE_URL?.trim() || "";
  const agentCoreUrl = isProd
    ? rawAgentUrl.startsWith("https://")
      ? rawAgentUrl
      : ""
    : rawAgentUrl || "http://127.0.0.1:8000";

  if (!agentCoreUrl) {
    console.warn("[agent-chat] AGENT_CORE_URL ausente o sin https:// en producción; usando fallback Next.js.");
  }

  if (agentCoreUrl) {
    const bearerToken = mintOAuthBearerToken({
      sub: session.customerId,
      scopes: ["chat:write"],
    });
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${bearerToken}`,
    };

    try {
      const upstream = await fetch(`${agentCoreUrl}/api/agent/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          channel: "web",
          thread_id: session.threadId,
          customer_id: session.customerId,
          text: parsed.data.text,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        console.error(`[agent-chat] agent-core respondió HTTP ${upstream.status}`);
      } else {
        const data: unknown = await upstream.json();
        if (
          data !== null &&
          typeof data === "object" &&
          typeof (data as { reply?: unknown }).reply === "string"
        ) {
          const payload = data as {
            run_id?: string;
            thread_id?: string;
            intent?: string;
            reply: string;
            quotes?: unknown[];
            verified_quotes?: Array<{
              product_id: string;
              name: string;
              price_cents: number;
              unit: string;
              requested_qty?: number;
              available: boolean;
            }>;
            cartActions?: unknown[];
            [key: string]: unknown;
          };
          const verifiedQuotes = Array.isArray(payload.verified_quotes)
            ? payload.verified_quotes
            : [];
          const normalizedQuotes = Array.isArray(payload.quotes)
            ? payload.quotes
            : verifiedQuotes.map((q) => ({
                product_id: q.product_id,
                name: q.name,
                price_cents: q.price_cents,
                unit: q.unit,
                available: q.available,
              }));
          const normalizedCartActions = Array.isArray(payload.cartActions)
            ? payload.cartActions
            : payload.intent === "cart_action"
              ? verifiedQuotes
                  .filter((q) => q.available)
                  .map((q) => ({
                    productId: q.product_id,
                    name: q.name,
                    priceCents: q.price_cents,
                    unit: q.unit,
                    quantity: q.requested_qty ?? 1,
                  }))
              : [];
          return attachSessionCookie(
            NextResponse.json({
              ...payload,
              quotes: normalizedQuotes,
              cartActions: normalizedCartActions,
            })
          );
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[agent-chat] Error conectando con agent-core: ${message}`);
      // Fallback inteligente contra inventario vivo si agent-core Python no está levantado
    }
  }

  const products = await getInventoryRepository().listActiveProducts();
  const deterministic = buildSmartFallbackReply(parsed.data.text, products);

  if (isDeterministicWebRoute(parsed.data.text, deterministic.intent)) {
    return attachSessionCookie(
      NextResponse.json({
        run_id: "deterministic-web",
        thread_id: session.threadId,
        intent: deterministic.intent,
        reply: deterministic.reply,
        quotes: deterministic.quotes,
        cartActions: deterministic.cartActions,
      })
    );
  }

  // Carril indeterminista: RAG Qdrant + Catálogo MongoDB + LLM local (GPU vía Cloudflare)
  const qdrantHits = await searchQdrantContext(parsed.data.text);
  const mergedProductIds = Array.from(
    new Set([...deterministic.quotes.map((q) => q.product_id), ...qdrantHits.productIds])
  );
  const llmReply = await synthesizeWithOllama(
    parsed.data.text,
    products,
    mergedProductIds,
    qdrantHits.policies
  );

  return attachSessionCookie(
    NextResponse.json({
      run_id: llmReply ? "cloudflare-llm-qdrant" : "local-fallback",
      thread_id: session.threadId,
      intent: deterministic.intent,
      reply: llmReply ?? deterministic.reply,
      quotes: deterministic.quotes,
      cartActions: deterministic.cartActions,
    })
  );
}
