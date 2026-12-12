"use client";

import React, { useState } from "react";
import { MessageCircle, X, Send, Sparkles } from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [threadId] = useState(() => `web-${Math.random().toString(36).slice(2, 10)}`);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "¡Hola! Soy el asistente de Frutería Nexus. Pregúntame precios reales, stock o qué pedir hoy.",
    },
  ]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId,
          customerId: threadId,
          text: trimmed,
        }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: data.reply || "No pude procesar tu consulta ahora mismo.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "Error de conexión con el asistente. Inténtalo de nuevo.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir asistente virtual de Frutería Nexus"
          className="inline-flex items-center gap-2 rounded-full bg-emerald-800 px-4 py-3 text-sm font-bold text-white shadow-lg hover:bg-emerald-900 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-emerald-700"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          <span>Asistente IA</span>
        </button>
      ) : (
        <div
          role="dialog"
          aria-label="Asistente Comercial Frutería Nexus"
          className="flex h-[460px] w-[340px] sm:w-[380px] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between bg-emerald-800 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-200" aria-hidden="true" />
              <span className="text-sm font-bold">Asistente Frutería Nexus</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar asistente"
              className="rounded-lg p-1 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 p-3.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-line leading-relaxed ${
                  m.role === "user"
                    ? "ml-auto bg-emerald-800 text-white"
                    : "mr-auto border border-zinc-200 bg-white text-zinc-900"
                }`}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="mr-auto rounded-2xl border border-zinc-200 bg-white px-3.5 py-2 text-xs text-zinc-500">
                Consultando catálogo oficial...
              </div>
            )}
          </div>

          <form onSubmit={sendMessage} className="flex items-center gap-2 border-t border-zinc-200 bg-white p-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ej: Ponme 2 kilos de naranjas..."
              aria-label="Escribe tu mensaje al asistente"
              className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-emerald-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Enviar mensaje"
              className="rounded-xl bg-emerald-800 p-2 text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
