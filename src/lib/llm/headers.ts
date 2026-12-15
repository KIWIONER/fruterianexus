/**
 * Construye cabeceras para llamadas OpenAI-compatible hacia Ollama local
 * a través del túnel de Cloudflare + WAF (X-Alquimia-Gateway-Key).
 */
export function buildOllamaHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey?.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const gatewaySecret = process.env.LLM_GATEWAY_SECRET?.trim();
  if (gatewaySecret) {
    headers["X-Alquimia-Gateway-Key"] = gatewaySecret;
  }
  return headers;
}
