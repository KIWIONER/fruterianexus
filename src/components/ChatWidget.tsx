"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, X, Send, Sparkles, Plus } from "lucide-react";
import type { CartEntry } from "./CheckoutForm";

interface ChatQuote {
  product_id: string;
  name: string;
  price_cents: number;
  unit: string;
  image?: string;
  available: boolean;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  quotes?: ChatQuote[];
}

interface ChatWidgetProps {
  onAddProduct?: (entry: CartEntry) => void;
}

const QUICK_PROMPTS = [
  "¿Cuánto cuesta el plátano?",
  "Horario de reparto",
  "Ponme 2 kilos de manzana roja",
];

export function ChatWidget({ onAddProduct }: ChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "¡Hola! Soy el asistente de Frutería Nexus. Pregúntame precios reales, stock o pídeme que añada fruta a tu cesta.",
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const msgSeqRef = useRef(0);

  function nextMsgId(prefix: string): string {
    msgSeqRef.current += 1;
    return `${prefix}-${msgSeqRef.current}`;
  }

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  async function submitText(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = { id: nextMsgId("u"), role: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: nextMsgId("err"),
            role: "assistant",
            text: data.error || "No pude procesar tu consulta ahora mismo.",
          },
        ]);
        return;
      }

      // Ejecutar acciones de carrito si el agente añadió productos
      if (Array.isArray(data.cartActions) && onAddProduct) {
        for (const action of data.cartActions) {
          onAddProduct({
            productId: action.productId,
            name: action.name,
            priceCents: action.priceCents,
            unit: action.unit,
            image: action.image || "/imagenes/tomate-rama.jpg",
            quantity: action.quantity || 1,
          });
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("a"),
          role: "assistant",
          text: data.reply || "No pude procesar tu consulta ahora mismo.",
          quotes: Array.isArray(data.quotes) ? data.quotes : undefined,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("err"),
          role: "assistant",
          text: "Error de conexión con el asistente. Inténtalo de nuevo.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitText(input);
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir asistente virtual de Frutería Nexus"
          className="inline-flex items-center gap-2 rounded-full bg-emerald-900 px-5 py-3.5 text-sm font-bold text-white shadow-xl hover:bg-emerald-950 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-emerald-700"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          <span>Asistente IA</span>
        </button>
      ) : (
        <div
          role="dialog"
          aria-label="Asistente Comercial Frutería Nexus"
          className="flex h-[540px] w-[360px] sm:w-[420px] flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between bg-[#0B2E1E] px-4 py-3.5 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              <div>
                <span className="block text-sm font-bold leading-none">Asistente Frutería Nexus</span>
                <span className="text-[10px] text-emerald-200">Precios y stock en tiempo real</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar asistente"
              className="rounded-lg p-1 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-[#F8F7F2] p-3.5">
            {messages.map((m) => (
              <div key={m.id} className="space-y-2">
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                    m.role === "user"
                      ? "ml-auto bg-emerald-900 text-white"
                      : "mr-auto border border-zinc-200 bg-white text-zinc-900 shadow-2xs"
                  }`}
                >
                  {m.text}
                </div>

                {m.quotes && m.quotes.length > 0 && onAddProduct && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.quotes
                      .filter((q) => q.available)
                      .slice(0, 3)
                      .map((q) => (
                        <button
                          key={q.product_id}
                          type="button"
                          onClick={() =>
                            onAddProduct({
                              productId: q.product_id,
                              name: q.name,
                              priceCents: q.price_cents,
                              unit: q.unit,
                              image: q.image || "/imagenes/tomate-rama.jpg",
                              quantity: 1,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-700/30 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-50 shadow-2xs"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          {q.name} ({(q.price_cents / 100).toFixed(2)} €)
                        </button>
                      ))}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && !loading && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitText(prompt)}
                    className="rounded-full border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 hover:border-emerald-700 hover:text-emerald-900"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="mr-auto rounded-2xl border border-zinc-200 bg-white px-3.5 py-2 text-xs text-zinc-500">
                Consultando catálogo oficial...
              </div>
            )}
          </div>

          <form
            onSubmit={handleFormSubmit}
            className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ej: Ponme 2 kilos de manzanas..."
              aria-label="Escribe tu mensaje al asistente"
              className="flex-1 rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Enviar mensaje"
              className="rounded-xl bg-emerald-900 p-2 text-white hover:bg-emerald-950 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
