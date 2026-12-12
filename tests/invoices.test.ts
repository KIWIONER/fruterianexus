import { describe, it, expect, beforeEach } from "vitest";
import { ADMIN_COOKIE_NAME, signAdminSessionToken } from "@/lib/admin-auth";
import { getInMemoryRepositoryForTests } from "@/lib/repositories/inventory";
import { resetInvoicesForTests } from "@/lib/repositories/invoices";
import { POST as uploadInvoicePOST } from "@/app/api/admin/invoices/route";
import { POST as approveInvoicePOST } from "@/app/api/admin/invoices/[id]/approve/route";

describe("Gestión Documental OCR + Human-in-the-Loop (Fase 5)", () => {
  const repo = getInMemoryRepositoryForTests();

  beforeEach(() => {
    repo.reset(20);
    resetInvoicesForTests();
  });

  function adminCookie() {
    const token = signAdminSessionToken({
      userId: "admin-1",
      email: "admin@fruterianexus.com",
      role: "admin",
    });
    return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`;
  }

  it("rechaza subida sin sesión admin (401)", async () => {
    const form = new FormData();
    form.append("file", new File([Buffer.from("%PDF-1.4\n")], "test.pdf"));
    const res = await uploadInvoicePOST(
      new Request("http://localhost:3000/api/admin/invoices", {
        method: "POST",
        body: form,
      })
    );
    expect(res.status).toBe(401);
  });

  it("rechaza archivos disfrazados sin magic bytes válidos (400)", async () => {
    const form = new FormData();
    form.append("file", new File([Buffer.from("not a real pdf")], "fake.pdf"));
    const res = await uploadInvoicePOST(
      new Request("http://localhost:3000/api/admin/invoices", {
        method: "POST",
        headers: { cookie: adminCookie() },
        body: form,
      })
    );
    expect(res.status).toBe(400);
  });

  it("extrae líneas, detecta duplicados (409) y suma stock solo tras aprobación humana", async () => {
    const pdfContent = Buffer.from(
      "%PDF-1.4\nProveedor: MercaLocal\nAlbaran: ALB-55\nTOM. RAMA | 8 kg | 1,50 € | 12,00 €\n",
      "utf8"
    );

    const form1 = new FormData();
    form1.append("file", new File([pdfContent], "albaran55.pdf"));
    const res1 = await uploadInvoicePOST(
      new Request("http://localhost:3000/api/admin/invoices", {
        method: "POST",
        headers: { cookie: adminCookie() },
        body: form1,
      })
    );
    expect(res1.status).toBe(201);
    const { invoice } = await res1.json();
    expect(invoice.status).toBe("awaiting_human_review");
    expect((await repo.getProductById("201"))?.stockQty).toBe(20); // Aún no sumado

    // Duplicado -> 409 Conflict
    const form2 = new FormData();
    form2.append("file", new File([pdfContent], "albaran55_dup.pdf"));
    const resDup = await uploadInvoicePOST(
      new Request("http://localhost:3000/api/admin/invoices", {
        method: "POST",
        headers: { cookie: adminCookie() },
        body: form2,
      })
    );
    expect(resDup.status).toBe(409);

    // Aprobación Human-in-the-Loop -> suma +8 kg a Tomate Rama (201)
    const resApprove = await approveInvoicePOST(
      new Request(`http://localhost:3000/api/admin/invoices/${invoice.id}/approve`, {
        method: "POST",
        headers: { cookie: adminCookie(), "Content-Type": "application/json" },
        body: JSON.stringify({ confirmMathOverride: false }),
      }),
      { params: Promise.resolve({ id: invoice.id }) }
    );
    expect(resApprove.status).toBe(200);
    expect((await repo.getProductById("201"))?.stockQty).toBe(28);
  });
});
