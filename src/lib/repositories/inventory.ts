import { randomUUID } from "crypto";
import { CATALOG, type Product } from "@/lib/catalog";
import { getMongoClient, getMongoDb } from "@/lib/mongodb";

export type OrderStatus =
  | "draft"
  | "pending_payment"
  | "paid"
  | "preparing"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "refunded";

export interface InventoryProduct extends Product {
  readonly stockQty: number;
  readonly isActive: boolean;
}

export interface OrderItemInput {
  readonly productId: string;
  readonly productName: string;
  readonly unitPriceCents: number;
  readonly quantity: number;
  readonly lineTotalCents: number;
}

export interface CreateOrderInput {
  readonly customerName: string;
  readonly customerEmail?: string;
  readonly shippingAddressLine1: string;
  readonly shippingCity: string;
  readonly shippingZip: string;
  readonly totalCents: number;
  readonly items: readonly OrderItemInput[];
}

export interface OrderRecord {
  readonly id: string;
  readonly status: OrderStatus;
  readonly totalCents: number;
  readonly stripePaymentIntentId?: string;
  readonly customerName: string;
  readonly customerEmail?: string;
  readonly items: readonly OrderItemInput[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ConfirmOrderResult {
  readonly applied: boolean;
  readonly duplicate: boolean;
  readonly orderId: string;
}

export class InsufficientStockError extends Error {
  constructor(
    public readonly productId: string,
    public readonly requested: number,
    public readonly available: number
  ) {
    super(
      `Stock insuficiente para "${productId}": solicitado ${requested}, disponible ${available}.`
    );
    this.name = "InsufficientStockError";
  }
}

export class OrderNotFoundError extends Error {
  constructor(orderId: string) {
    super(`Pedido no encontrado: ${orderId}`);
    this.name = "OrderNotFoundError";
  }
}

export interface InventoryRepository {
  listActiveProducts(): Promise<readonly InventoryProduct[]>;
  getProductById(id: string): Promise<InventoryProduct | undefined>;
  createPendingOrder(input: CreateOrderInput): Promise<OrderRecord>;
  attachPaymentIntent(orderId: string, paymentIntentId: string): Promise<void>;
  confirmOrderAndDecrementStock(params: {
    eventId: string;
    eventType: string;
    orderId: string;
    paymentIntentId: string;
  }): Promise<ConfirmOrderResult>;
  markOrderPaymentFailed(orderId: string): Promise<void>;
}

// ============================================================================
// Implementación Transaccional en Memoria (Dev local sin MONGODB_URI + Tests)
// ============================================================================
export class InMemoryInventoryRepository implements InventoryRepository {
  private products = new Map<string, InventoryProduct>();
  private orders = new Map<string, OrderRecord>();
  private processedEvents = new Set<string>();
  private customers = new Map<string, { ordersCount: number; totalSpentCents: number }>();

  constructor(initialStock = 50) {
    this.reset(initialStock);
  }

  reset(defaultStock = 50): void {
    this.products.clear();
    this.orders.clear();
    this.processedEvents.clear();
    this.customers.clear();
    for (const item of CATALOG) {
      this.products.set(item.id, {
        ...item,
        stockQty: item.inStock ? defaultStock : 0,
        inStock: defaultStock > 0 && item.inStock,
        isActive: true,
      });
    }
  }

  setStockForTest(productId: string, stockQty: number): void {
    const existing = this.products.get(productId);
    if (!existing) throw new Error(`Unknown product ${productId}`);
    this.products.set(productId, {
      ...existing,
      stockQty,
      inStock: stockQty > 0,
    });
  }

  getOrderForTest(orderId: string): OrderRecord | undefined {
    return this.orders.get(orderId);
  }

  getCustomerStatsForTest(email: string) {
    return this.customers.get(email);
  }

  listOrdersForAdmin(): OrderRecord[] {
    return [...this.orders.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  setOrderStatusForAdmin(orderId: string, nextStatus: OrderStatus): OrderRecord {
    const order = this.orders.get(orderId);
    if (!order) throw new OrderNotFoundError(orderId);
    const updated: OrderRecord = {
      ...order,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    this.orders.set(orderId, updated);
    return updated;
  }

  updateProductForAdmin(
    productId: string,
    patch: { priceCents?: number; stockQty?: number; isActive?: boolean }
  ): InventoryProduct {
    const existing = this.products.get(productId);
    if (!existing) throw new Error(`Producto no encontrado: ${productId}`);
    const nextStock = patch.stockQty ?? existing.stockQty;
    const updated: InventoryProduct = {
      ...existing,
      priceCents: patch.priceCents ?? existing.priceCents,
      stockQty: nextStock,
      inStock: nextStock > 0,
      isActive: patch.isActive ?? existing.isActive,
    };
    this.products.set(productId, updated);
    return updated;
  }

  listCustomersForAdmin(): Array<{
    email: string;
    ordersCount: number;
    totalSpentCents: number;
  }> {
    return [...this.customers.entries()].map(([email, stats]) => ({
      email,
      ordersCount: stats.ordersCount,
      totalSpentCents: stats.totalSpentCents,
    }));
  }

  async listActiveProducts(): Promise<readonly InventoryProduct[]> {
    return [...this.products.values()].filter((p) => p.isActive);
  }

  async getProductById(id: string): Promise<InventoryProduct | undefined> {
    return this.products.get(id);
  }

  async createPendingOrder(input: CreateOrderInput): Promise<OrderRecord> {
    const now = new Date().toISOString();
    const record: OrderRecord = {
      id: randomUUID(),
      status: "pending_payment",
      totalCents: input.totalCents,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      items: input.items,
      createdAt: now,
      updatedAt: now,
    };
    this.orders.set(record.id, record);
    return record;
  }

  async attachPaymentIntent(orderId: string, paymentIntentId: string): Promise<void> {
    const order = this.orders.get(orderId);
    if (!order) throw new OrderNotFoundError(orderId);
    this.orders.set(orderId, {
      ...order,
      stripePaymentIntentId: paymentIntentId,
      updatedAt: new Date().toISOString(),
    });
  }

  async confirmOrderAndDecrementStock(params: {
    eventId: string;
    eventType: string;
    orderId: string;
    paymentIntentId: string;
  }): Promise<ConfirmOrderResult> {
    const { eventId, orderId, paymentIntentId } = params;

    if (this.processedEvents.has(eventId)) {
      return { applied: false, duplicate: true, orderId };
    }

    const order = this.orders.get(orderId);
    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    if (order.status === "paid") {
      this.processedEvents.add(eventId);
      return { applied: false, duplicate: true, orderId };
    }

    const stagedUpdates: { product: InventoryProduct; nextStock: number }[] = [];
    for (const item of order.items) {
      const prod = this.products.get(item.productId);
      const available = prod?.stockQty ?? 0;
      if (!prod || available < item.quantity) {
        throw new InsufficientStockError(item.productId, item.quantity, available);
      }
      stagedUpdates.push({
        product: prod,
        nextStock: Number((available - item.quantity).toFixed(3)),
      });
    }

    for (const { product, nextStock } of stagedUpdates) {
      this.products.set(product.id, {
        ...product,
        stockQty: nextStock,
        inStock: nextStock > 0,
      });
    }

    if (order.customerEmail) {
      const prev = this.customers.get(order.customerEmail) ?? {
        ordersCount: 0,
        totalSpentCents: 0,
      };
      this.customers.set(order.customerEmail, {
        ordersCount: prev.ordersCount + 1,
        totalSpentCents: prev.totalSpentCents + order.totalCents,
      });
    }

    this.orders.set(orderId, {
      ...order,
      status: "paid",
      stripePaymentIntentId: paymentIntentId,
      updatedAt: new Date().toISOString(),
    });

    this.processedEvents.add(eventId);
    return { applied: true, duplicate: false, orderId };
  }

  async markOrderPaymentFailed(orderId: string): Promise<void> {
    const order = this.orders.get(orderId);
    if (!order || order.status === "paid") return;
    this.orders.set(orderId, {
      ...order,
      status: "cancelled",
      updatedAt: new Date().toISOString(),
    });
  }
}

// ============================================================================
// Implementación MongoDB con Transacciones ACID Multi-Documento (Producción)
// ============================================================================
class MongoInventoryRepository implements InventoryRepository {
  async listActiveProducts(): Promise<readonly InventoryProduct[]> {
    const db = await getMongoDb();
    const docs = await db
      .collection<{
        id: string;
        name: string;
        category: Product["category"];
        unit: Product["unit"];
        priceCents: number;
        stockQty: number;
        image: string;
        inStock?: boolean;
        isActive: boolean;
      }>("products")
      .find({ isActive: true })
      .sort({ id: 1 })
      .toArray();

    return docs.map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      unit: d.unit,
      priceCents: d.priceCents,
      stockQty: Number(d.stockQty ?? 0),
      image: d.image,
      inStock: (d.stockQty ?? 0) > 0,
      isActive: d.isActive,
    }));
  }

  async getProductById(id: string): Promise<InventoryProduct | undefined> {
    const db = await getMongoDb();
    const d = await db
      .collection<{
        id: string;
        name: string;
        category: Product["category"];
        unit: Product["unit"];
        priceCents: number;
        stockQty: number;
        image: string;
        isActive: boolean;
      }>("products")
      .findOne({ id });

    if (!d) return undefined;
    return {
      id: d.id,
      name: d.name,
      category: d.category,
      unit: d.unit,
      priceCents: d.priceCents,
      stockQty: Number(d.stockQty ?? 0),
      image: d.image,
      inStock: (d.stockQty ?? 0) > 0,
      isActive: d.isActive,
    };
  }

  async createPendingOrder(input: CreateOrderInput): Promise<OrderRecord> {
    const db = await getMongoDb();
    const now = new Date().toISOString();
    const record: OrderRecord & {
      shippingAddressLine1: string;
      shippingCity: string;
      shippingZip: string;
    } = {
      id: randomUUID(),
      status: "pending_payment",
      totalCents: input.totalCents,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      shippingAddressLine1: input.shippingAddressLine1,
      shippingCity: input.shippingCity,
      shippingZip: input.shippingZip,
      items: input.items,
      createdAt: now,
      updatedAt: now,
    };
    await db.collection("orders").insertOne(record);
    return record;
  }

  async attachPaymentIntent(orderId: string, paymentIntentId: string): Promise<void> {
    const db = await getMongoDb();
    await db
      .collection("orders")
      .updateOne(
        { id: orderId },
        { $set: { stripePaymentIntentId: paymentIntentId, updatedAt: new Date().toISOString() } }
      );
  }

  async confirmOrderAndDecrementStock(params: {
    eventId: string;
    eventType: string;
    orderId: string;
    paymentIntentId: string;
  }): Promise<ConfirmOrderResult> {
    const client = await getMongoClient();
    const db = await getMongoDb();
    const session = client.startSession();
    let result: ConfirmOrderResult = {
      applied: false,
      duplicate: false,
      orderId: params.orderId,
    };

    try {
      await session.withTransaction(async () => {
        const existingEvent = await db
          .collection("stripe_events")
          .findOne({ eventId: params.eventId }, { session });

        if (existingEvent) {
          result = { applied: false, duplicate: true, orderId: params.orderId };
          return;
        }

        const order = await db
          .collection<OrderRecord>("orders")
          .findOne({ id: params.orderId }, { session });

        if (!order) {
          throw new OrderNotFoundError(params.orderId);
        }

        if (order.status === "paid") {
          await db.collection("stripe_events").insertOne(
            {
              eventId: params.eventId,
              eventType: params.eventType,
              paymentIntentId: params.paymentIntentId,
              processedAt: new Date(),
            },
            { session }
          );
          result = { applied: false, duplicate: true, orderId: params.orderId };
          return;
        }

        // Descuento atómico condicional por producto (previene overselling)
        for (const item of order.items) {
          const updatedProd = await db.collection("products").findOneAndUpdate(
            { id: item.productId, stockQty: { $gte: item.quantity } },
            {
              $inc: { stockQty: -item.quantity },
              $set: { updatedAt: new Date() },
            },
            { session, returnDocument: "after" }
          );

          if (!updatedProd) {
            throw new InsufficientStockError(item.productId, item.quantity, 0);
          }

          if (Number(updatedProd.stockQty ?? 0) <= 0) {
            await db
              .collection("products")
              .updateOne({ id: item.productId }, { $set: { inStock: false } }, { session });
          }
        }

        if (order.customerEmail) {
          await db.collection("customers").updateOne(
            { email: order.customerEmail },
            {
              $set: {
                name: order.customerName,
                updatedAt: new Date(),
              },
              $inc: {
                ordersCount: 1,
                totalSpentCents: order.totalCents,
              },
              $setOnInsert: {
                email: order.customerEmail,
                createdAt: new Date(),
              },
            },
            { upsert: true, session }
          );
        }

        await db.collection("orders").updateOne(
          { id: params.orderId },
          {
            $set: {
              status: "paid",
              stripePaymentIntentId: params.paymentIntentId,
              updatedAt: new Date().toISOString(),
            },
          },
          { session }
        );

        await db.collection("stripe_events").insertOne(
          {
            eventId: params.eventId,
            eventType: params.eventType,
            paymentIntentId: params.paymentIntentId,
            processedAt: new Date(),
          },
          { session }
        );

        result = { applied: true, duplicate: false, orderId: params.orderId };
      });
    } finally {
      await session.endSession();
    }

    return result;
  }

  async markOrderPaymentFailed(orderId: string): Promise<void> {
    const db = await getMongoDb();
    await db
      .collection("orders")
      .updateOne(
        { id: orderId, status: "pending_payment" },
        { $set: { status: "cancelled", updatedAt: new Date().toISOString() } }
      );
  }
}

const inMemorySingleton = new InMemoryInventoryRepository();
const mongoSingleton = new MongoInventoryRepository();

export function getInventoryRepository(): InventoryRepository {
  if (process.env.MONGODB_URI) {
    return mongoSingleton;
  }
  return inMemorySingleton;
}

export function getInMemoryRepositoryForTests(): InMemoryInventoryRepository {
  return inMemorySingleton;
}
