"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Shield,
  Package,
  ShoppingCart,
  Users,
  Bell,
  History,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  FileText,
  Upload,
} from "lucide-react";
import { formatEuro } from "@/lib/catalog";
import type { InventoryProduct, OrderRecord, OrderStatus } from "@/lib/repositories/inventory";
import type { AuditLogEntry, OperationalAlert } from "@/lib/repositories/admin";
import type { SupplierInvoiceRecord } from "@/lib/repositories/invoices";

interface OverviewData {
  kpis: {
    totalOrders: number;
    totalRevenueCents: number;
    activeProducts: number;
    lowStockCount: number;
  };
  alerts: OperationalAlert[];
  orders: OrderRecord[];
  products: readonly InventoryProduct[];
  customers: Array<{ email: string; ordersCount: number; totalSpentCents: number }>;
  auditLogs: readonly AuditLogEntry[];
}

interface AdminDashboardClientProps {
  initialAuthenticated: boolean;
  adminEmail?: string;
  initialData?: OverviewData;
}

const NEXT_STATUS_LABEL: Partial<Record<OrderStatus, { next: OrderStatus; label: string }>> = {
  paid: { next: "preparing", label: "Pasar a Preparación" },
  preparing: { next: "out_for_delivery", label: "Enviar a Reparto" },
  out_for_delivery: { next: "delivered", label: "Marcar Entregado" },
};

export function AdminDashboardClient({
  initialAuthenticated,
  adminEmail,
  initialData,
}: AdminDashboardClientProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [data, setData] = useState<OverviewData | undefined>(initialData);
  const [tab, setTab] = useState<"orders" | "catalog" | "invoices" | "crm" | "audit">("orders");
  const [invoices, setInvoices] = useState<SupplierInvoiceRecord[]>([]);

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function refreshOverview() {
    const [ovRes, invRes] = await Promise.all([
      fetch("/api/admin/overview"),
      fetch("/api/admin/invoices"),
    ]);
    if (ovRes.ok) {
      setData(await ovRes.json());
    }
    if (invRes.ok) {
      const invJson = await invRes.json();
      setInvoices(invJson.invoices || []);
    }
  }

  async function handleInvoiceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/admin/invoices", {
      method: "POST",
      body: formData,
    });
    const json = await res.json();
    if (res.ok) {
      setToast(`Albarán "${file.name}" procesado para revisión humana.`);
      await refreshOverview();
    } else {
      setToast(json.error || "Error al procesar el albarán.");
    }
    e.target.value = "";
  }

  async function handleInvoiceDecision(invoiceId: string, action: "approve" | "reject", confirmMath = false) {
    const res = await fetch(`/api/admin/invoices/${invoiceId}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmMathOverride: confirmMath }),
    });
    const json = await res.json();
    if (res.ok) {
      setToast(
        action === "approve"
          ? "Albarán aprobado: stock actualizado y sincronizado."
          : "Albarán rechazado."
      );
      await refreshOverview();
    } else {
      setToast(json.error || "No se pudo completar la acción.");
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLoginError(json.error || "Acceso denegado.");
        return;
      }
      setAuthenticated(true);
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setData(undefined);
  }

  async function handleTransitionOrder(orderId: string, nextStatus: OrderStatus) {
    const res = await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      setToast(`Pedido actualizado a "${nextStatus}"`);
      await refreshOverview();
    }
  }

  async function handleQuickStockUpdate(productId: string, stockQty: number, priceCents: number) {
    const res = await fetch(`/api/admin/products/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stockQty, priceCents }),
    });
    if (res.ok) {
      setToast("Catálogo actualizado y sincronizado.");
      await refreshOverview();
    }
  }

  if (!authenticated || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-100 px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-lg space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Shield className="h-6 w-6 text-emerald-800" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-extrabold text-zinc-900">Panel Admin — Frutería Nexus</h1>
              <p className="text-xs text-zinc-600">Acceso privado para equipo autorizado</p>
            </div>
          </div>

          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold text-zinc-800 mb-1">
              Email corporativo
            </label>
            <input
              id="admin-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@fruterianexus.com"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="admin-pass" className="block text-xs font-semibold text-zinc-800 mb-1">
              Contraseña
            </label>
            <input
              id="admin-pass"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {loginError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {loginError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {busy ? "Verificando..." : "Entrar al Panel"}
          </button>

          <Link
            href="/"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-zinc-50 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Volver a la web oficial
          </Link>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-emerald-800" aria-hidden="true" />
            <div>
              <h1 className="text-base font-extrabold">Panel Operativo — Frutería Nexus</h1>
              <p className="text-xs text-zinc-600">{adminEmail || "Equipo autorizado"}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {toast && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {toast}
            </span>
            <button type="button" onClick={() => setToast(null)} className="underline">
              Ocultar
            </button>
          </div>
        )}

        {/* KPIs */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Métricas principales">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Pedidos Totales</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{data.kpis.totalOrders}</p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Ingresos Confirmados</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-800">
              {formatEuro(data.kpis.totalRevenueCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Productos Activos</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{data.kpis.activeProducts}</p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Alertas Stock Bajo</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-700">
              {data.kpis.lowStockCount}
            </p>
          </div>
        </section>

        {/* Alertas */}
        {data.alerts.length > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900">
              <Bell className="h-4 w-4" aria-hidden="true" />
              Notificaciones operativas ({data.alerts.length})
            </h2>
            <ul className="space-y-1 text-xs text-amber-950">
              {data.alerts.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>{a.title}:</strong> {a.detail}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Navegación */}
        <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3" role="tablist">
          {[
            { id: "orders", label: "Pedidos", icon: ShoppingCart },
            { id: "catalog", label: "Catálogo y Stock", icon: Package },
            { id: "invoices", label: "Albaranes OCR", icon: FileText },
            { id: "crm", label: "CRM Clientes", icon: Users },
            { id: "audit", label: "Auditoría", icon: History },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                tab === id
                  ? "bg-emerald-800 text-white"
                  : "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* Contenido */}
        {tab === "orders" && (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            {data.orders.length === 0 ? (
              <p className="p-6 text-sm text-zinc-600">No hay pedidos registrados todavía.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">Pedido</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.orders.map((o) => {
                    const transition = NEXT_STATUS_LABEL[o.status];
                    return (
                      <tr key={o.id}>
                        <td className="px-4 py-3 font-mono">{o.id.slice(0, 8)}</td>
                        <td className="px-4 py-3 font-semibold">{o.customerName}</td>
                        <td className="px-4 py-3 tabular-nums font-bold">
                          {formatEuro(o.totalCents)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-semibold">
                            {o.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {transition ? (
                            <button
                              type="button"
                              onClick={() => handleTransitionOrder(o.id, transition.next)}
                              className="rounded-lg bg-emerald-800 px-3 py-1 text-white font-semibold hover:bg-emerald-900"
                            >
                              {transition.label}
                            </button>
                          ) : (
                            <span className="text-zinc-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "catalog" && (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Categoría</th>
                  <th className="px-4 py-3">Precio</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Acción rápida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {data.products.slice(0, 25).map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold">{p.name}</td>
                    <td className="px-4 py-3 text-zinc-600">{p.category}</td>
                    <td className="px-4 py-3 tabular-nums">{formatEuro(p.priceCents)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {p.stockQty} {p.unit}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleQuickStockUpdate(p.id, p.stockQty + 10, p.priceCents)}
                        className="rounded-lg border border-emerald-700 px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        +10 {p.unit}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "invoices" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5">
              <div>
                <h2 className="text-sm font-extrabold text-zinc-900">
                  Subir Albarán o Factura de Proveedor (PDF / JPG / PNG)
                </h2>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Extracción automática con revisión Human-in-the-Loop obligatoria antes de sumar stock.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-900">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Subir Documento</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={handleInvoiceUpload}
                  className="hidden"
                />
              </label>
            </div>

            {invoices.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">
                No hay albaranes cargados todavía.
              </div>
            ) : (
              <div className="space-y-4">
                {invoices.map((inv) => {
                  const hasMismatch = inv.lines.some((l) => l.mathMismatch);
                  return (
                    <div key={inv.id} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-extrabold text-zinc-900">
                            {inv.supplierName} — {inv.documentNumber}
                          </span>
                          <p className="text-xs text-zinc-500">
                            {inv.fileName} · Estado: <strong>{inv.status}</strong>
                          </p>
                        </div>
                        {inv.status === "awaiting_human_review" && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleInvoiceDecision(inv.id, "approve", hasMismatch)}
                              className="rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                            >
                              Aprobar y Sumar Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => handleInvoiceDecision(inv.id, "reject")}
                              className="rounded-xl border border-red-300 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                            >
                              Rechazar
                            </button>
                          </div>
                        )}
                      </div>

                      {inv.lines.length > 0 && (
                        <table className="w-full text-left text-xs border-t border-zinc-100">
                          <thead>
                            <tr className="text-zinc-500">
                              <th className="py-2">Descripción</th>
                              <th className="py-2">Match Catálogo</th>
                              <th className="py-2">Cantidad</th>
                              <th className="py-2">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-100">
                            {inv.lines.map((l) => (
                              <tr key={l.id} className={l.mathMismatch ? "bg-amber-50" : ""}>
                                <td className="py-2">{l.rawDescription}</td>
                                <td className="py-2 font-semibold">{l.matchedProductName || "Sin match"}</td>
                                <td className="py-2">
                                  {l.quantity} {l.unit}
                                </td>
                                <td className="py-2 font-bold">
                                  {formatEuro(l.lineTotalCents)} {l.mathMismatch ? "⚠️" : ""}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "crm" && (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            {data.customers.length === 0 ? (
              <p className="p-6 text-sm text-zinc-600">Aún no hay clientes registrados en CRM.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Pedidos</th>
                    <th className="px-4 py-3">Gasto Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.customers.map((c) => (
                    <tr key={c.email}>
                      <td className="px-4 py-3 font-semibold">{c.email}</td>
                      <td className="px-4 py-3 tabular-nums">{c.ordersCount}</td>
                      <td className="px-4 py-3 tabular-nums font-bold">
                        {formatEuro(c.totalSpentCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "audit" && (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            {data.auditLogs.length === 0 ? (
              <p className="p-6 text-sm text-zinc-600">Sin eventos de auditoría todavía.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Entidad</th>
                    <th className="px-4 py-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 text-zinc-500">{log.createdAt}</td>
                      <td className="px-4 py-3">{log.actorEmail}</td>
                      <td className="px-4 py-3 font-mono">
                        {log.entityType}:{log.entityId.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 font-semibold">{log.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
