import { NextResponse } from "next/server";
import { z } from "zod";
import { getInventoryRepository } from "@/lib/repositories/inventory";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { matchesSemanticSearch } from "@/lib/search";

const ChatRequestSchema = z
  .object({
    threadId: z.string().min(1).max(128),
    customerId: z.string().min(1).max(128),
    text: z.string().trim().min(1).max(2000),
  })
  .strict();

export async function POST(request: Request) {
  const rl = checkRateLimit(`agent-chat:${getClientIp(request)}`, 30, 60 * 1000);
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

  const agentCoreUrl = process.env.AGENT_CORE_URL || "http://127.0.0.1:8000";

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.AGENT_INTERNAL_SECRET) {
    headers["X-Internal-Secret"] = process.env.AGENT_INTERNAL_SECRET;
  }

  try {
    const upstream = await fetch(`${agentCoreUrl}/api/agent/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        channel: "web",
        thread_id: parsed.data.threadId,
        customer_id: parsed.data.customerId,
        text: parsed.data.text,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (upstream.ok) {
      const data = await upstream.json();
      return NextResponse.json(data);
    }
  } catch {
    // Fallback determinista contra inventario vivo si agent-core Python no está levantado localmente
  }

  const products = await getInventoryRepository().listActiveProducts();
  const matches = products
    .filter((p) => matchesSemanticSearch(p, parsed.data.text))
    .slice(0, 4);

  const reply =
    matches.length > 0
      ? "Productos disponibles en catálogo oficial:\n" +
        matches
          .map(
            (m) =>
              `- ${m.name}: ${(m.priceCents / 100).toFixed(2)} €/${m.unit} (${
                m.inStock && m.stockQty > 0 ? "Disponible" : "Agotado"
              })`
          )
          .join("\n")
      : "¡Hola! Pregúntame por cualquier fruta, verdura, caja semanal o zona de reparto.";

  return NextResponse.json({
    run_id: "local-fallback",
    thread_id: parsed.data.threadId,
    intent: "catalog_query",
    reply,
  });
}
