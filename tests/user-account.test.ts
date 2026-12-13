import { describe, expect, it } from "vitest";
import { POST as authPost } from "@/app/api/user/auth/route";
import { GET as accountGet } from "@/app/api/user/account/route";
import { PATCH as addressPatch } from "@/app/api/user/address/route";
import { POST as subPost } from "@/app/api/user/subscriptions/route";
import { DELETE as subDelete, PATCH as subPatch } from "@/app/api/user/subscriptions/[id]/route";

function extractCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

describe("Panel de Usuario y Suscripciones Semanales", () => {
  it("rechaza acceso sin sesión (401 Fail-Closed)", async () => {
    const res = await accountGet(new Request("http://localhost:3000/api/user/account"));
    expect(res.status).toBe(401);
  });

  it("permite registro, gestión de dirección, suscripción semanal y aislamiento entre usuarios", async () => {
    const regRes = await authPost(
      new Request("http://localhost:3000/api/user/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.1.1.1" },
        body: JSON.stringify({
          action: "register",
          name: "Lucía Vega",
          email: "lucia@example.com",
          password: "PasswordSegura123",
        }),
      })
    );
    expect(regRes.status).toBe(200);
    const cookieA = extractCookie(regRes);
    expect(cookieA).toContain("fn_user_session=");

    const createSubRes = await subPost(
      new Request("http://localhost:3000/api/user/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieA },
        body: JSON.stringify({
          boxId: "box-1",
          householdSize: "3-4",
          deliveryDay: "miercoles",
          shippingAddress: { line1: "Calle Sol 10", city: "Madrid", zip: "28001" },
        }),
      })
    );
    expect(createSubRes.status).toBe(201);
    const created = await createSubRes.json();
    expect(created.subscription.boxesCount).toBe(1);
    expect(created.subscription.unitPriceCents).toBe(3735);
    expect(created.subscription.deliveryDay).toBe("miercoles");

    const subId = created.subscription.id as string;

    const patchSubRes = await subPatch(
      new Request(`http://localhost:3000/api/user/subscriptions/${subId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: cookieA },
        body: JSON.stringify({
          deliveryDay: "viernes",
          status: "paused",
          shippingAddress: { line1: "Av. Libertad 22", city: "Madrid", zip: "28002" },
        }),
      }),
      { params: Promise.resolve({ id: subId }) }
    );
    expect(patchSubRes.status).toBe(200);
    const updated = await patchSubRes.json();
    expect(updated.subscription.deliveryDay).toBe("viernes");
    expect(updated.subscription.status).toBe("paused");
    expect(updated.subscription.shippingAddress.line1).toBe("Av. Libertad 22");

    const addrRes = await addressPatch(
      new Request("http://localhost:3000/api/user/address", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: cookieA },
        body: JSON.stringify({ line1: "Plaza Mayor 5", city: "Madrid", zip: "28012" }),
      })
    );
    expect(addrRes.status).toBe(200);

    // Otro usuario no puede modificar la suscripción de Lucía (anti-IDOR)
    const regB = await authPost(
      new Request("http://localhost:3000/api/user/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.1.1.2" },
        body: JSON.stringify({
          action: "register",
          name: "Carlos Ruiz",
          email: "carlos@example.com",
          password: "OtraPassword123",
        }),
      })
    );
    const cookieB = extractCookie(regB);
    const idorAttempt = await subDelete(
      new Request(`http://localhost:3000/api/user/subscriptions/${subId}`, {
        method: "DELETE",
        headers: { cookie: cookieB },
      }),
      { params: Promise.resolve({ id: subId }) }
    );
    expect(idorAttempt.status).toBe(404);

    // Cancelación legítima elimina la suscripción y devuelve confirmación
    const delRes = await subDelete(
      new Request(`http://localhost:3000/api/user/subscriptions/${subId}`, {
        method: "DELETE",
        headers: { cookie: cookieA },
      }),
      { params: Promise.resolve({ id: subId }) }
    );
    expect(delRes.status).toBe(200);
    const delData = await delRes.json();
    expect(delData.deleted).toBe(true);

    const afterAccRes = await accountGet(
      new Request("http://localhost:3000/api/user/account", { headers: { cookie: cookieA } })
    );
    const afterAcc = await afterAccRes.json();
    expect(afterAcc.subscriptions).toHaveLength(0);
  });
});
