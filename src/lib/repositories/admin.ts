import { randomUUID } from "crypto";
import { revalidateTag } from "next/cache";
import { mintOAuthBearerToken } from "@/lib/oauth-session";
import {
  getInMemoryRepositoryForTests,
  getInventoryRepository,
  type InventoryProduct,
  type OrderRecord,
  type OrderStatus,
} from "./inventory";

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  draft: ["pending_payment", "cancelled"],
  pending_payment: ["paid", "cancelled"],
  paid: ["preparing", "refunded"],
  preparing: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
  refunded: [],
};

export class InvalidOrderTransitionError extends Error {
  constructor(fromStatus: OrderStatus, toStatus: OrderStatus) {
    super(`Transición de pedido no permitida: "${fromStatus}" -> "${toStatus}".`);
    this.name = "InvalidOrderTransitionError";
  }
}

export interface AuditLogEntry {
  readonly id: string;
  readonly actorId: string;
  readonly actorEmail: string;
  readonly entityType: "order" | "product" | "invoice";
  readonly entityId: string;
  readonly action: string;
  readonly previousValue: Record<string, unknown>;
  readonly newValue: Record<string, unknown>;
  readonly createdAt: string;
}

export interface OperationalAlert {
  readonly id: string;
  readonly severity: "warning" | "info";
  readonly title: string;
  readonly detail: string;
}

const inMemoryAuditLogs: AuditLogEntry[] = [];

export function getAuditLogsForAdmin(): readonly AuditLogEntry[] {
  return [...inMemoryAuditLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function clearAuditLogsForTests(): void {
  inMemoryAuditLogs.length = 0;
}

export async function triggerCatalogSync(): Promise<{ revalidated: boolean; qdrantSynced: boolean }> {
  let revalidated = false;
  try {
    revalidateTag("catalog", "max");
    revalidated = true;
  } catch {
    // Fuera de contexto Next.js (ej. Vitest)
  }

  let qdrantSynced = false;
  const agentCoreUrl = process.env.AGENT_CORE_URL;
  if (agentCoreUrl) {
    try {
      const token = mintOAuthBearerToken({
        sub: "system:admin-sync",
        scopes: ["catalog:index"],
      });
      const res = await fetch(`${agentCoreUrl}/api/agent/index`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2500),
      });
      qdrantSynced = res.ok;
    } catch {
      qdrantSynced = false;
    }
  }
  return { revalidated, qdrantSynced };
}

export async function transitionOrderStatusAsAdmin(params: {
  orderId: string;
  nextStatus: OrderStatus;
  actorId: string;
  actorEmail: string;
}): Promise<OrderRecord> {
  const mem = getInMemoryRepositoryForTests();
  const order = mem.getOrderForTest(params.orderId);
  if (!order) {
    throw new Error(`Pedido no encontrado: ${params.orderId}`);
  }

  const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(params.nextStatus)) {
    throw new InvalidOrderTransitionError(order.status, params.nextStatus);
  }

  const updated = mem.setOrderStatusForAdmin(params.orderId, params.nextStatus);

  inMemoryAuditLogs.push({
    id: randomUUID(),
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    entityType: "order",
    entityId: params.orderId,
    action: "status_change",
    previousValue: { status: order.status },
    newValue: { status: params.nextStatus },
    createdAt: new Date().toISOString(),
  });

  return updated;
}

export async function updateProductAsAdmin(params: {
  productId: string;
  priceCents?: number;
  stockQty?: number;
  isActive?: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<{ product: InventoryProduct; sync: { revalidated: boolean; qdrantSynced: boolean } }> {
  const mem = getInMemoryRepositoryForTests();
  const prev = await mem.getProductById(params.productId);
  if (!prev) {
    throw new Error(`Producto no encontrado: ${params.productId}`);
  }

  const updated = mem.updateProductForAdmin(params.productId, {
    priceCents: params.priceCents,
    stockQty: params.stockQty,
    isActive: params.isActive,
  });

  inMemoryAuditLogs.push({
    id: randomUUID(),
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    entityType: "product",
    entityId: params.productId,
    action: "catalog_update",
    previousValue: {
      priceCents: prev.priceCents,
      stockQty: prev.stockQty,
      isActive: prev.isActive,
    },
    newValue: {
      priceCents: updated.priceCents,
      stockQty: updated.stockQty,
      isActive: updated.isActive,
    },
    createdAt: new Date().toISOString(),
  });

  const sync = await triggerCatalogSync();
  return { product: updated, sync };
}

export async function getAdminOverviewData() {
  const repo = getInventoryRepository();
  const mem = getInMemoryRepositoryForTests();
  const products = await repo.listActiveProducts();
  const orders = mem.listOrdersForAdmin();
  const customers = mem.listCustomersForAdmin();
  const auditLogs = getAuditLogsForAdmin();

  const lowStockAlerts: OperationalAlert[] = products
    .filter((p) => p.stockQty <= 5)
    .map((p) => ({
      id: `low-${p.id}`,
      severity: "warning",
      title: `Stock bajo: ${p.name}`,
      detail: `Quedan ${p.stockQty} ${p.unit} disponibles.`,
    }));

  const paidOrderAlerts: OperationalAlert[] = orders
    .filter((o) => o.status === "paid")
    .slice(0, 5)
    .map((o) => ({
      id: `paid-${o.id}`,
      severity: "info",
      title: `Pedido pagado listo para preparar`,
      detail: `${o.customerName} — ${(o.totalCents / 100).toFixed(2)} €`,
    }));

  const totalRevenueCents = orders
    .filter((o) => ["paid", "preparing", "out_for_delivery", "delivered"].includes(o.status))
    .reduce((acc, o) => acc + o.totalCents, 0);

  return {
    kpis: {
      totalOrders: orders.length,
      totalRevenueCents,
      activeProducts: products.length,
      lowStockCount: lowStockAlerts.length,
    },
    alerts: [...lowStockAlerts, ...paidOrderAlerts],
    orders,
    products,
    customers,
    auditLogs: auditLogs.slice(0, 30),
  };
}
