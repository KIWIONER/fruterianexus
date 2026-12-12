import { describe, it, expect, beforeEach, vi } from "vitest";
import nextConfig from "../next.config";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { POST as loginPOST } from "@/app/api/admin/login/route";
import { POST as chatPOST } from "@/app/api/agent/chat/route";

describe("Hardening OWASP Top 10 & LLM10", () => {
  beforeEach(() => {
    resetRateLimitsForTests();
    vi.restoreAllMocks();
  });

  it("configura cabeceras de seguridad HTTP en next.config.ts", async () => {
    const rules = await nextConfig.headers!();
    const globalHeaders = rules[0].headers;
    const keys = globalHeaders.map((h) => h.key);
    expect(keys).toContain("X-Frame-Options");
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("Referrer-Policy");
    expect(keys).toContain("Permissions-Policy");
  });

  it("aplica rate limiting (429) contra fuerza bruta en /api/admin/login", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await loginPOST(
        new Request("http://localhost:3000/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.55" },
          body: JSON.stringify({ email: "admin@fruterianexus.com", password: "wrong" }),
        })
      );
      expect(res.status).toBe(401);
    }

    const blocked = await loginPOST(
      new Request("http://localhost:3000/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.55" },
        body: JSON.stringify({ email: "admin@fruterianexus.com", password: "wrong" }),
      })
    );
    expect(blocked.status).toBe(429);
  });

  it("aplica rate limiting (429) en /api/agent/chat (OWASP LLM10)", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    for (let i = 0; i < 30; i++) {
      const res = await chatPOST(
        new Request("http://localhost:3000/api/agent/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.88" },
          body: JSON.stringify({ threadId: "t1", customerId: "c1", text: "hola" }),
        })
      );
      expect(res.status).toBe(200);
    }

    const blocked = await chatPOST(
      new Request("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.88" },
        body: JSON.stringify({ threadId: "t1", customerId: "c1", text: "hola" }),
      })
    );
    expect(blocked.status).toBe(429);
  });

  it("ignora customerId/threadId del body y emite sesión HttpOnly firmada en servidor", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ run_id: "r1", thread_id: "web:srv", intent: "catalog_query", reply: "ok" }), {
          status: 200,
        })
      );

    const res = await chatPOST(
      new Request("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.99" },
        body: JSON.stringify({
          customerId: "wa:34600000000",
          threadId: "wa:34600000000",
          text: "hola",
        }),
      })
    );

    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toContain("fn_chat_session=");
    expect(setCookie.toLowerCase()).toContain("httponly");

    const upstreamBody = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(upstreamBody.customer_id).toMatch(/^web:/);
    expect(upstreamBody.customer_id).not.toBe("wa:34600000000");
    expect(upstreamBody.thread_id).toMatch(/^web:/);
  });
});
