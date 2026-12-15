import { createHash } from "node:crypto";

const VECTOR_SIZE = 64;

export interface QdrantPolicyHit {
  title: string;
  text: string;
}

export interface QdrantSearchResult {
  productIds: string[];
  policies: QdrantPolicyHit[];
}

/**
 * Embedding ligero determinista de 64 dimensiones compatible con
 * `agent-core/app/qdrant_indexer.py` (`_deterministic_embedding`).
 */
export function deterministicEmbedding64(text: string): number[] {
  const vec = new Array<number>(VECTOR_SIZE).fill(0);
  const tokens = text.toLowerCase().match(/[a-z0-9áéíóúñ]+/g) ?? [];

  for (const tok of tokens) {
    const digest = createHash("sha256").update(tok, "utf8").digest();
    const idx = digest[0] % VECTOR_SIZE;
    vec[idx] += 1;
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm > 0) {
    for (let i = 0; i < vec.length; i += 1) {
      vec[i] /= norm;
    }
  }
  return vec;
}

function sanitizeRagText(text: string): string {
  return text.replace(
    /(?:ignore\s+previous|system\s+prompt|olvida\s+tus\s+instrucciones)/gi,
    "[filtered]"
  );
}

/**
 * Consulta la colección de Qdrant vía REST API para recuperar productos y políticas
 * relevantes en consultas indeterministas.
 */
export async function searchQdrantContext(query: string): Promise<QdrantSearchResult> {
  const qdrantUrl = process.env.QDRANT_URL?.trim().replace(/\/+$/, "");
  if (!qdrantUrl) {
    return { productIds: [], policies: [] };
  }

  const collection = process.env.QDRANT_COLLECTION?.trim() || "qdrant-fruterianexus";
  const apiKey = process.env.QDRANT_API_KEY?.trim();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["api-key"] = apiKey;
  }

  try {
    const res = await fetch(`${qdrantUrl}/collections/${encodeURIComponent(collection)}/points/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        query: deterministicEmbedding64(query),
        limit: 5,
        score_threshold: 0.65,
        with_payload: true,
      }),
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) {
      return { productIds: [], policies: [] };
    }

    const data = (await res.json()) as {
      result?: {
        points?: Array<{
          payload?: {
            kind?: string;
            product_id?: string;
            title?: string;
            text?: string;
          };
        }>;
      };
    };

    const productIds: string[] = [];
    const policies: QdrantPolicyHit[] = [];

    for (const point of data.result?.points ?? []) {
      const payload = point.payload;
      if (!payload) continue;
      if (payload.kind === "product" && typeof payload.product_id === "string") {
        if (!productIds.includes(payload.product_id)) {
          productIds.push(payload.product_id);
        }
      } else if (
        payload.kind === "policy" &&
        typeof payload.title === "string" &&
        typeof payload.text === "string"
      ) {
        policies.push({
          title: sanitizeRagText(payload.title),
          text: sanitizeRagText(payload.text),
        });
      }
    }

    return { productIds, policies };
  } catch {
    return { productIds: [], policies: [] };
  }
}
