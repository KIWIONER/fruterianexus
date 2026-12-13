import { z } from "zod";
import { getProductById, type Product } from "./catalog";
import type { InventoryProduct, InventoryRepository } from "./repositories/inventory";

export const CheckoutItemSchema = z
  .object({
    productId: z.string().min(1).max(64),
    quantity: z.number().int().min(1).max(99),
  })
  .strict();

export const CustomerShippingSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180).optional(),
    address_line1: z.string().trim().min(4).max(200),
    address_city: z.string().trim().min(2).max(100),
    address_zip: z.string().trim().regex(/^\d{5}$/, "Código postal español inválido (5 dígitos)"),
  })
  .strict();

export const DELIVERY_DAYS = [
  "lunes",
  "martes",
  "miercoles",
  "jueves",
  "viernes",
  "sabado",
] as const;

export type DeliveryDay = (typeof DELIVERY_DAYS)[number];

export const BoxSubscriptionSchema = z
  .object({
    householdSize: z.enum(["1-2", "3-4", "5+"]),
    deliveryDay: z.enum(DELIVERY_DAYS),
  })
  .strict();

export type BoxSubscription = z.infer<typeof BoxSubscriptionSchema>;

export function calculateSubscriptionBoxPriceCents(
  basePriceCents: number,
  householdSize: BoxSubscription["householdSize"]
): number {
  if (householdSize === "3-4") return Math.round(basePriceCents * 1.5);
  if (householdSize === "5+") return basePriceCents * 2;
  return basePriceCents;
}

export const CreatePaymentRequestSchema = z
  .object({
    items: z.array(CheckoutItemSchema).min(1).max(50),
    customer: CustomerShippingSchema,
    subscription: BoxSubscriptionSchema.optional(),
  })
  .strict();

export type CreatePaymentRequest = z.infer<typeof CreatePaymentRequestSchema>;

export interface PricedLineItem {
  readonly product: Product;
  readonly quantity: number;
  readonly lineTotalCents: number;
}

export interface ServerOrderCalculation {
  readonly lineItems: readonly PricedLineItem[];
  readonly totalCents: number;
}

export class PricingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingValidationError";
  }
}

function mergeQuantities(
  items: readonly z.infer<typeof CheckoutItemSchema>[]
): Map<string, number> {
  const merged = new Map<string, number>();
  for (const item of items) {
    const prev = merged.get(item.productId) ?? 0;
    const next = prev + item.quantity;
    if (next > 99) {
      throw new PricingValidationError(
        `La cantidad total para el producto "${item.productId}" supera el límite permitido (99).`
      );
    }
    merged.set(item.productId, next);
  }
  return merged;
}

/**
 * Cálculo síncrono contra catálogo estático (para pruebas unitarias puras).
 */
export function calculateServerOrderTotal(
  items: readonly z.infer<typeof CheckoutItemSchema>[]
): ServerOrderCalculation {
  const mergedQuantities = mergeQuantities(items);
  const lineItems: PricedLineItem[] = [];
  let totalCents = 0;

  for (const [productId, quantity] of mergedQuantities.entries()) {
    const product = getProductById(productId);
    if (!product) {
      throw new PricingValidationError(`Producto no encontrado en catálogo oficial: "${productId}".`);
    }
    if (!product.inStock) {
      throw new PricingValidationError(`Producto sin stock disponible: "${product.name}".`);
    }
    const lineTotalCents = product.priceCents * quantity;
    totalCents += lineTotalCents;
    lineItems.push({ product, quantity, lineTotalCents });
  }

  if (totalCents < 50) {
    throw new PricingValidationError("El importe mínimo de pedido para Stripe es de 0,50 €.");
  }

  return { lineItems, totalCents };
}

/**
 * Cálculo asíncrono contra inventario vivo en Base de Datos (Fase 2).
 */
export async function calculateLiveOrderTotal(
  items: readonly z.infer<typeof CheckoutItemSchema>[],
  repo: InventoryRepository,
  subscription?: BoxSubscription
): Promise<ServerOrderCalculation> {
  const mergedQuantities = mergeQuantities(items);
  const lineItems: PricedLineItem[] = [];
  let totalCents = 0;

  for (const [productId, quantity] of mergedQuantities.entries()) {
    const product: InventoryProduct | undefined = await repo.getProductById(productId);
    if (!product || !product.isActive) {
      throw new PricingValidationError(`Producto no encontrado en catálogo oficial: "${productId}".`);
    }
    if (!product.inStock || product.stockQty < quantity) {
      throw new PricingValidationError(
        `Stock insuficiente para "${product.name}" (disponible: ${product.stockQty} ${product.unit}).`
      );
    }
    const unitPriceCents =
      subscription && product.category === "cajas"
        ? calculateSubscriptionBoxPriceCents(product.priceCents, subscription.householdSize)
        : product.priceCents;
    const lineTotalCents = unitPriceCents * quantity;
    totalCents += lineTotalCents;
    lineItems.push({
      product: unitPriceCents === product.priceCents ? product : { ...product, priceCents: unitPriceCents },
      quantity,
      lineTotalCents,
    });
  }

  if (totalCents < 50) {
    throw new PricingValidationError("El importe mínimo de pedido para Stripe es de 0,50 €.");
  }

  return { lineItems, totalCents };
}
