import { describe, it, expect } from "vitest";
import {
  CreatePaymentRequestSchema,
  PricingValidationError,
  calculateServerOrderTotal,
} from "@/lib/pricing";
import { POST as createPaymentPOST } from "@/app/api/create-payment/route";

const validCustomer = {
  name: "Lucía Fernández",
  email: "lucia@ejemplo.com",
  address_line1: "Calle Gran Vía 45",
  address_city: "Madrid",
  address_zip: "28013",
};

describe("Motor de Precios en Servidor (Zero Trust)", () => {
  it("calcula el total oficial en céntimos desde el catálogo", () => {
    const result = calculateServerOrderTotal([
      { productId: "101", quantity: 2 }, // Manzana Roja: 150 * 2 = 300
      { productId: "box-1", quantity: 1 }, // Caja Ensalada Real: 2490
    ]);

    expect(result.totalCents).toBe(2790);
    expect(result.lineItems).toHaveLength(2);
  });

  it("acumula cantidades si el mismo productId aparece repetido", () => {
    const result = calculateServerOrderTotal([
      { productId: "101", quantity: 2 },
      { productId: "101", quantity: 3 },
    ]);
    expect(result.totalCents).toBe(750);
  });

  it("rechaza productId inexistente en catálogo oficial", () => {
    expect(() =>
      calculateServerOrderTotal([{ productId: "no-existe-999", quantity: 1 }])
    ).toThrow(PricingValidationError);
  });

  it("rechaza payload si el cliente intenta inyectar un campo 'price' (strict)", () => {
    const tamperedPayload = {
      items: [{ productId: "101", quantity: 2, price: 0.01 }],
      customer: validCustomer,
    };

    const parsed = CreatePaymentRequestSchema.safeParse(tamperedPayload);
    expect(parsed.success).toBe(false);
  });

  it("rechaza cantidades negativas, cero o decimales", () => {
    expect(
      CreatePaymentRequestSchema.safeParse({
        items: [{ productId: "101", quantity: 0 }],
        customer: validCustomer,
      }).success
    ).toBe(false);

    expect(
      CreatePaymentRequestSchema.safeParse({
        items: [{ productId: "101", quantity: -3 }],
        customer: validCustomer,
      }).success
    ).toBe(false);

    expect(
      CreatePaymentRequestSchema.safeParse({
        items: [{ productId: "101", quantity: 1.5 }],
        customer: validCustomer,
      }).success
    ).toBe(false);
  });

  it("POST /api/create-payment rechaza con 400 si el cliente envía 'price' en JSON", async () => {
    const res = await createPaymentPOST(
      new Request("http://localhost:3000/api/create-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ productId: "101", quantity: 2, price: 1 }],
          customer: validCustomer,
        }),
      })
    );
    expect(res.status).toBe(400);
  });
});
