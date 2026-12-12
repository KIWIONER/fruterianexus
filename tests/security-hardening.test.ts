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
});
