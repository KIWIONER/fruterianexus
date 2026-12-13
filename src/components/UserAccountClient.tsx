"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  CreditCard,
  LogOut,
  MapPin,
  Package,
  Pause,
  Play,
  Plus,
  Scale,
  ShoppingBag,
  User,
  Users,
  XCircle,
} from "lucide-react";
import { formatEuro } from "@/lib/catalog";
import {
  DELIVERY_DAYS,
  calculateSubscriptionBoxPriceCents,
  type DeliveryDay,
} from "@/lib/pricing";
import {
  BOX_HIGHLIGHTS,
  formatPricePerKg,
  getScaledBoxContents,
} from "@/data/boxes-and-recipes";
import type { InventoryProduct } from "@/lib/repositories/inventory";
import type {
  BoxSubscriptionRecord,
  UserAddress,
  UserOrderSummary,
} from "@/lib/repositories/user-account";
import { CheckoutForm } from "./CheckoutForm";

interface UserProfile {
  email: string;
  name: string;
  defaultAddress: UserAddress | null;
}

const DAY_LABELS: Record<DeliveryDay, { full: string; short: string }> = {
  lunes: { full: "Lunes", short: "Lun" },
  martes: { full: "Martes", short: "Mar" },
  miercoles: { full: "Miércoles", short: "Mié" },
  jueves: { full: "Jueves", short: "Jue" },
  viernes: { full: "Viernes", short: "Vie" },
  sabado: { full: "Sábado", short: "Sáb" },
};

const HOUSEHOLD_OPTIONS: ReadonlyArray<{ value: "1-2" | "3-4" | "5+"; label: string }> = [
  { value: "1-2", label: "1 – 2 personas" },
  { value: "3-4", label: "3 – 4 personas" },
  { value: "5+", label: "5+ personas" },
];

const SUB_STATUS_STYLES: Record<BoxSubscriptionRecord["status"], string> = {
  active: "bg-emerald-600 text-white",
  paused: "bg-amber-500 text-white",
  cancelled: "bg-zinc-600 text-white",
};

const SUB_STATUS_LABELS: Record<BoxSubscriptionRecord["status"], string> = {
  active: "Activa",
  paused: "Pausada",
  cancelled: "Cancelada",
};

export function UserAccountClient() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<UserOrderSummary[]>([]);
  const [subscriptions, setSubscriptions] = useState<BoxSubscriptionRecord[]>([]);
  const [boxes, setBoxes] = useState<InventoryProduct[]>([]);
  const [activeTab, setActiveTab] = useState<"subscriptions" | "orders" | "address">(
    "subscriptions"
  );

  // Auth form
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Feedback
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Address form
  const [addrLine1, setAddrLine1] = useState("");
  const [addrCity, setAddrCity] = useState("");
  const [addrZip, setAddrZip] = useState("");
  const [addrSaving, setAddrSaving] = useState(false);

  // New subscription form
  const [showNewSub, setShowNewSub] = useState(false);
  const [newBoxId, setNewBoxId] = useState("box-1");
  const [newHousehold, setNewHousehold] = useState<"1-2" | "3-4" | "5+">("1-2");
  const [newDay, setNewDay] = useState<DeliveryDay>("miercoles");
  const [newSubLine1, setNewSubLine1] = useState("");
  const [newSubCity, setNewSubCity] = useState("");
  const [newSubZip, setNewSubZip] = useState("");
  const [payingNewSub, setPayingNewSub] = useState(false);

  async function refreshAccount() {
    const res = await fetch("/api/user/account", { cache: "no-store" });
    if (res.status === 401) {
      setUser(null);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    setUser(data.user);
    setOrders(data.orders || []);
    setSubscriptions(data.subscriptions || []);
    setBoxes(data.boxes || []);
    if (data.boxes?.[0]?.id) {
      setNewBoxId((prev) => prev || data.boxes[0].id);
    }
    if (data.user?.defaultAddress) {
      setAddrLine1(data.user.defaultAddress.line1);
      setAddrCity(data.user.defaultAddress.city);
      setAddrZip(data.user.defaultAddress.zip);
      setNewSubLine1(data.user.defaultAddress.line1);
      setNewSubCity(data.user.defaultAddress.city);
      setNewSubZip(data.user.defaultAddress.zip);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/user/account", { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setUser(null);
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        setUser(data.user);
        setOrders(data.orders || []);
        setSubscriptions(data.subscriptions || []);
        setBoxes(data.boxes || []);
        if (data.boxes?.[0]?.id) {
          setNewBoxId((prev) => prev || data.boxes[0].id);
        }
        if (data.user?.defaultAddress) {
          setAddrLine1(data.user.defaultAddress.line1);
          setAddrCity(data.user.defaultAddress.city);
          setAddrZip(data.user.defaultAddress.zip);
          setNewSubLine1(data.user.defaultAddress.line1);
          setNewSubCity(data.user.defaultAddress.city);
          setNewSubZip(data.user.defaultAddress.zip);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const payload =
        authMode === "register"
          ? { action: "register", name: authName, email: authEmail, password: authPassword }
          : { action: "login", email: authEmail, password: authPassword };
      const res = await fetch("/api/user/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "No se pudo iniciar sesión.");
        return;
      }
      await refreshAccount();
    } catch {
      setAuthError("Error de conexión.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/user/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setUser(null);
    setOrders([]);
    setSubscriptions([]);
  }

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setAddrSaving(true);
    try {
      const res = await fetch("/api/user/address", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ line1: addrLine1, city: addrCity, zip: addrZip }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "No se pudo guardar la dirección.");
        return;
      }
      setUser((prev) => (prev ? { ...prev, defaultAddress: data.defaultAddress } : prev));
      setNotice("Dirección principal actualizada correctamente.");
    } finally {
      setAddrSaving(false);
    }
  }

  async function handleUpdateSubscription(
    id: string,
    patch: {
      boxId?: string;
      householdSize?: "1-2" | "3-4" | "5+";
      deliveryDay?: DeliveryDay;
      status?: "active" | "paused" | "cancelled";
      shippingAddress?: UserAddress;
    },
    successText: string
  ) {
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch(`/api/user/subscriptions/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "No se pudo actualizar la suscripción.");
      return;
    }
    setSubscriptions((prev) => prev.map((s) => (s.id === id ? data.subscription : s)));
    setNotice(successText);
  }

  async function handleCancelSubscription(id: string, boxName: string) {
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch(`/api/user/subscriptions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "No se pudo cancelar la suscripción.");
      return;
    }
    setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    setNotice(
      `Confirmación de cancelación: tu suscripción a "${data.boxName || boxName}" ha sido cancelada y eliminada. No recibirás más envíos ni cobros.`
    );
  }

  function handleStartSubscriptionPayment(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setPayingNewSub(true);
  }

  const selectedNewBox = boxes.find((b) => b.id === newBoxId) ?? boxes[0];
  const selectedNewBoxTotalCents = selectedNewBox
    ? calculateSubscriptionBoxPriceCents(selectedNewBox.priceCents, newHousehold)
    : 0;
  const newBoxContents = selectedNewBox
    ? getScaledBoxContents(selectedNewBox.id, newHousehold)
    : null;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F7F2] text-zinc-700">
        Cargando tu área de cliente...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F7F2] px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-7 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 hover:underline"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Volver a la tienda
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Área Cliente
            </span>
          </div>

          <h1 className="text-2xl font-extrabold text-zinc-900">
            {authMode === "login" ? "Accede a tu cuenta" : "Crea tu cuenta"}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Visualiza tus cajas semanales, cambia el día de entrega o pausa tu suscripción en un clic.
          </p>

          <div className="mt-5 grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-sm font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthMode("login");
                setAuthError(null);
              }}
              className={`rounded-lg py-2 transition-colors ${
                authMode === "login" ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-600"
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode("register");
                setAuthError(null);
              }}
              className={`rounded-lg py-2 transition-colors ${
                authMode === "register" ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-600"
              }`}
            >
              Registrarme
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {authMode === "register" && (
              <div>
                <label htmlFor="u-name" className="block text-xs font-bold text-zinc-800 mb-1">
                  Nombre completo
                </label>
                <input
                  id="u-name"
                  type="text"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="María García"
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="u-email" className="block text-xs font-bold text-zinc-800 mb-1">
                Email
              </label>
              <input
                id="u-email"
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="u-pass" className="block text-xs font-bold text-zinc-800 mb-1">
                Contraseña {authMode === "register" && "(mínimo 8 caracteres)"}
              </label>
              <input
                id="u-pass"
                type="password"
                required
                minLength={authMode === "register" ? 8 : 6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            {authError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-xl bg-emerald-900 py-3 text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-50"
            >
              {authBusy
                ? "Procesando..."
                : authMode === "login"
                ? "Entrar a Mi Cuenta"
                : "Crear Cuenta"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F2] text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Volver a la tienda
            </Link>
            <div>
              <h1 className="text-lg font-extrabold text-zinc-900">Hola, {user.name}</h1>
              <p className="text-xs text-zinc-500">{user.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("subscriptions")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
              activeTab === "subscriptions"
                ? "bg-emerald-900 text-white"
                : "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            <Package className="h-4 w-4" aria-hidden="true" />
            Suscripciones ({subscriptions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
              activeTab === "orders"
                ? "bg-emerald-900 text-white"
                : "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            Mis Pedidos ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("address")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
              activeTab === "address"
                ? "bg-emerald-900 text-white"
                : "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Mi Dirección
          </button>
        </div>

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3.5 text-sm font-semibold text-emerald-950 shadow-xs"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900">
            {errorMsg}
          </div>
        )}

        {/* TAB 1: SUSCRIPCIONES SEMANALES */}
        {activeTab === "subscriptions" && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-extrabold text-zinc-900">Tus Cajas Semanales</h2>
                <p className="text-sm text-zinc-600">
                  Recibes <strong>1 caja cada semana</strong> en el día elegido. Personalízala o páusala cuando quieras.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewSub((v) => !v);
                  setPayingNewSub(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-950"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {showNewSub ? "Cerrar configurador" : "Configurar nueva caja"}
              </button>
            </div>

            {showNewSub && selectedNewBox && (
              <div className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                  <h3 className="text-base font-extrabold text-zinc-900">
                    {payingNewSub
                      ? `Pago seguro — ${selectedNewBox.name}`
                      : "Nueva suscripción semanal (1 caja / semana)"}
                  </h3>
                </div>

                {payingNewSub ? (
                  <CheckoutForm
                    items={[
                      {
                        productId: selectedNewBox.id,
                        name: selectedNewBox.name,
                        priceCents: selectedNewBox.priceCents,
                        unit: selectedNewBox.unit,
                        image: selectedNewBox.image,
                        quantity: 1,
                      },
                    ]}
                    totalCents={selectedNewBoxTotalCents}
                    subscription={{
                      householdSize: newHousehold,
                      deliveryDay: newDay,
                    }}
                    defaultCustomer={{
                      name: user.name,
                      email: user.email,
                      address: newSubLine1,
                      city: newSubCity,
                      zip: newSubZip,
                    }}
                    onBack={() => setPayingNewSub(false)}
                    onSuccess={() => {
                      setPayingNewSub(false);
                      setShowNewSub(false);
                      setNotice(
                        `Pago completado y suscripción a "${selectedNewBox.name}" activada.`
                      );
                      void refreshAccount();
                    }}
                  />
                ) : (
                  <form onSubmit={handleStartSubscriptionPayment} className="space-y-5">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
                        1. Selecciona tu caja
                      </span>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {boxes.map((b) => {
                          const active = b.id === newBoxId;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => setNewBoxId(b.id)}
                              className={`flex flex-col overflow-hidden rounded-2xl border text-left transition-all ${
                                active
                                  ? "border-emerald-800 ring-2 ring-emerald-700/30 bg-emerald-50/50"
                                  : "border-zinc-200 bg-white hover:border-emerald-400"
                              }`}
                            >
                              <div className="relative h-28 w-full bg-zinc-100">
                                <Image
                                  src={b.image}
                                  alt={b.name}
                                  fill
                                  sizes="240px"
                                  className="object-cover"
                                />
                                {active && (
                                  <span className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-800 text-white shadow">
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  </span>
                                )}
                              </div>
                              <div className="p-3">
                                <p className="text-sm font-extrabold text-zinc-900">{b.name}</p>
                                <p className="text-xs font-bold text-emerald-800 mt-0.5 tabular-nums">
                                  {formatEuro(
                                    calculateSubscriptionBoxPriceCents(b.priceCents, newHousehold)
                                  )}{" "}
                                  <span className="text-[11px] font-medium text-zinc-500">
                                    (
                                    {formatPricePerKg(
                                      calculateSubscriptionBoxPriceCents(b.priceCents, newHousehold),
                                      getScaledBoxContents(b.id, newHousehold).totalWeightKg
                                    )}
                                    )
                                  </span>
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div>
                        <span className="block text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
                          2. Número de personas
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {HOUSEHOLD_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setNewHousehold(opt.value)}
                              className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                newHousehold === opt.value
                                  ? "border-emerald-800 bg-emerald-900 text-white"
                                  : "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-400"
                              }`}
                            >
                              <span className="block">{opt.label}</span>
                              <span className="block text-[11px] opacity-85 mt-0.5">
                                {formatEuro(
                                  calculateSubscriptionBoxPriceCents(
                                    selectedNewBox.priceCents,
                                    opt.value
                                  )
                                )}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
                          3. Día de entrega semanal
                        </span>
                        <div className="grid grid-cols-6 gap-1.5">
                          {DELIVERY_DAYS.map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setNewDay(d)}
                              className={`rounded-xl border py-2.5 text-xs font-bold transition-colors ${
                                newDay === d
                                  ? "border-emerald-800 bg-emerald-900 text-white"
                                  : "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-400"
                              }`}
                            >
                              {DAY_LABELS[d].short}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-bold text-zinc-700 mb-1">
                          Dirección
                        </label>
                        <input
                          type="text"
                          required
                          value={newSubLine1}
                          onChange={(e) => setNewSubLine1(e.target.value)}
                          placeholder="Calle Mayor 12, 3ºB"
                          className="w-full rounded-xl border border-zinc-300 px-3 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-700 mb-1">Ciudad</label>
                        <input
                          type="text"
                          required
                          value={newSubCity}
                          onChange={(e) => setNewSubCity(e.target.value)}
                          placeholder="Madrid"
                          className="w-full rounded-xl border border-zinc-300 px-3 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-700 mb-1">
                          Código postal
                        </label>
                        <input
                          type="text"
                          required
                          pattern="\d{5}"
                          value={newSubZip}
                          onChange={(e) => setNewSubZip(e.target.value)}
                          placeholder="28013"
                          className="w-full rounded-xl border border-zinc-300 px-3 py-2.5 text-sm"
                        />
                      </div>
                    </div>

                    {/* Contenido y peso detallado de la caja elegida */}
                    {newBoxContents && newBoxContents.items.length > 0 && (
                      <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                            Qué incluye {selectedNewBox.name}
                          </span>
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                            Peso total aprox.: {newBoxContents.totalWeightLabel}
                          </span>
                        </div>
                        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3 text-xs text-zinc-700">
                          {newBoxContents.items.map((item) => (
                            <li
                              key={item.name}
                              className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 border border-zinc-200/70"
                            >
                              <span className="truncate pr-2">{item.name}</span>
                              <span className="font-bold text-zinc-900 tabular-nums shrink-0">
                                {item.weightLabel}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Resumen de Subtotal + Botón de Pago */}
                    <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                          Resumen de suscripción · 1 caja / semana
                        </p>
                        <p className="text-sm text-zinc-700">
                          <strong>{selectedNewBox.name}</strong> · {newHousehold} personas · Cada{" "}
                          <strong>{DAY_LABELS[newDay].full.toLowerCase()}</strong> · Envío gratis
                        </p>
                        <p className="text-lg font-extrabold text-zinc-900 tabular-nums">
                          Subtotal: {formatEuro(selectedNewBoxTotalCents)}{" "}
                          <span className="text-xs font-semibold text-zinc-500">
                            / semana
                            {newBoxContents
                              ? ` (${formatPricePerKg(
                                  selectedNewBoxTotalCents,
                                  newBoxContents.totalWeightKg
                                )})`
                              : ""}
                          </span>
                        </p>
                      </div>

                      <button
                        type="submit"
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-900 px-6 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-950 transition-colors"
                      >
                        <CreditCard className="h-4 w-4" aria-hidden="true" />
                        Pasar al pago ({formatEuro(selectedNewBoxTotalCents)})
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {subscriptions.length === 0 ? (
              <div className="rounded-3xl border border-zinc-200 bg-white p-10 text-center">
                <Package className="mx-auto h-10 w-10 text-zinc-300" aria-hidden="true" />
                <p className="mt-3 text-base font-bold text-zinc-800">
                  Aún no tienes cajas semanales configuradas
                </p>
                <p className="mt-1 text-sm text-zinc-600">
                  Pulsa &ldquo;Configurar nueva caja&rdquo; arriba o elige tu caja desde la tienda.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {subscriptions.map((sub) => (
                  <SubscriptionCard
                    key={sub.id}
                    sub={sub}
                    boxes={boxes}
                    onUpdate={handleUpdateSubscription}
                    onCancel={handleCancelSubscription}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: MIS PEDIDOS */}
        {activeTab === "orders" && (
          <section className="space-y-4">
            <h2 className="text-xl font-extrabold text-zinc-900">Historial de Pedidos</h2>
            {orders.length === 0 ? (
              <div className="rounded-3xl border border-zinc-200 bg-white p-10 text-center">
                <ShoppingBag className="mx-auto h-10 w-10 text-zinc-300" aria-hidden="true" />
                <p className="mt-3 text-base font-bold text-zinc-800">
                  No hay pedidos asociados a {user.email}
                </p>
                <p className="mt-1 text-sm text-zinc-600">
                  Cuando realices un pedido usando este email, aparecerá aquí automáticamente.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                          Pedido {order.id}
                        </span>
                        <p className="text-xs text-zinc-500">
                          {new Date(order.createdAt).toLocaleString("es-ES")}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
                          {order.status}
                        </span>
                        <span className="text-lg font-extrabold text-zinc-900 tabular-nums">
                          {formatEuro(order.totalCents)}
                        </span>
                      </div>
                    </div>
                    <ul className="mt-3 space-y-1 text-sm text-zinc-700">
                      {order.items.map((item, idx) => (
                        <li key={`${order.id}-${idx}`} className="flex justify-between">
                          <span>
                            {item.productName} × {item.quantity}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatEuro(item.lineTotalCents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {order.shippingAddressLine1 && (
                      <p className="mt-3 flex items-center gap-1.5 border-t border-zinc-100 pt-3 text-xs text-zinc-600">
                        <MapPin className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                        {order.shippingAddressLine1}, {order.shippingCity} ({order.shippingZip})
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: MI DIRECCIÓN */}
        {activeTab === "address" && (
          <section className="max-w-xl">
            <form
              onSubmit={handleSaveAddress}
              className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4"
            >
              <h2 className="text-xl font-extrabold text-zinc-900">Dirección de entrega principal</h2>
              <p className="text-sm text-zinc-600">
                Usaremos esta dirección por defecto para tus próximas cajas semanales.
              </p>

              <div>
                <label htmlFor="addr-line1" className="block text-xs font-bold text-zinc-700 mb-1">
                  Calle, número y piso
                </label>
                <input
                  id="addr-line1"
                  type="text"
                  required
                  value={addrLine1}
                  onChange={(e) => setAddrLine1(e.target.value)}
                  placeholder="Calle Mayor 12, 3ºB"
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="addr-city" className="block text-xs font-bold text-zinc-700 mb-1">
                    Ciudad
                  </label>
                  <input
                    id="addr-city"
                    type="text"
                    required
                    value={addrCity}
                    onChange={(e) => setAddrCity(e.target.value)}
                    placeholder="Madrid"
                    className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="addr-zip" className="block text-xs font-bold text-zinc-700 mb-1">
                    Código postal
                  </label>
                  <input
                    id="addr-zip"
                    type="text"
                    required
                    pattern="\d{5}"
                    value={addrZip}
                    onChange={(e) => setAddrZip(e.target.value)}
                    placeholder="28013"
                    className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={addrSaving}
                className="rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-50"
              >
                {addrSaving ? "Guardando..." : "Guardar dirección"}
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}

function SubscriptionCard({
  sub,
  boxes,
  onUpdate,
  onCancel,
}: {
  sub: BoxSubscriptionRecord;
  boxes: InventoryProduct[];
  onUpdate: (
    id: string,
    patch: {
      boxId?: string;
      householdSize?: "1-2" | "3-4" | "5+";
      deliveryDay?: DeliveryDay;
      status?: "active" | "paused" | "cancelled";
      shippingAddress?: UserAddress;
    },
    successText: string
  ) => Promise<void>;
  onCancel: (id: string, boxName: string) => Promise<void>;
}) {
  const [boxId, setBoxId] = useState(sub.boxId);
  const [householdSize, setHouseholdSize] = useState(sub.householdSize);
  const [deliveryDay, setDeliveryDay] = useState<DeliveryDay>(sub.deliveryDay);
  const [line1, setLine1] = useState(sub.shippingAddress.line1);
  const [city, setCity] = useState(sub.shippingAddress.city);
  const [zip, setZip] = useState(sub.shippingAddress.zip);
  const [saving, setSaving] = useState(false);

  const isCancelled = sub.status === "cancelled";
  const selectedBox = boxes.find((b) => b.id === boxId);
  const displayImage = selectedBox?.image || sub.boxImage;
  const displayName = selectedBox?.name || sub.boxName;
  const displayPrice = selectedBox
    ? calculateSubscriptionBoxPriceCents(selectedBox.priceCents, householdSize)
    : sub.unitPriceCents;
  const boxInfo = BOX_HIGHLIGHTS[boxId];
  const scaledContents = getScaledBoxContents(boxId, householdSize);

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdate(
        sub.id,
        {
          boxId,
          householdSize,
          deliveryDay,
          shippingAddress: { line1, city, zip },
        },
        "Suscripción actualizada."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm">
      {/* Cabecera visual de la caja configurada */}
      <div className="grid grid-cols-1 md:grid-cols-12 border-b border-zinc-100">
        <div className="relative h-52 md:h-auto md:col-span-4 bg-zinc-100">
          <Image
            src={displayImage}
            alt={displayName}
            fill
            sizes="(max-width: 768px) 100vw, 360px"
            className="object-cover"
          />
          <span
            className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-extrabold shadow ${SUB_STATUS_STYLES[sub.status]}`}
          >
            {SUB_STATUS_LABELS[sub.status]}
          </span>
        </div>

        <div className="flex flex-col justify-between p-6 md:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                {boxInfo?.badge || "Caja Semanal"}
              </span>
              <h3 className="mt-0.5 text-2xl font-extrabold text-zinc-900">{displayName}</h3>
              <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                {boxInfo?.description || "Selección fresca semanal directa de huerta."}
              </p>
            </div>
            <div className="text-right">
              <span className="block text-xs font-bold uppercase text-zinc-500">1 caja / semana</span>
              <span className="text-2xl font-extrabold text-emerald-900 tabular-nums">
                {formatEuro(displayPrice)}
              </span>
              <span className="block text-[11px] font-semibold text-zinc-500 tabular-nums">
                ({formatPricePerKg(displayPrice, scaledContents.totalWeightKg)})
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-900">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Cada {DAY_LABELS[deliveryDay].full}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-900">
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              {scaledContents.totalWeightLabel} aprox.
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1.5 text-zinc-800">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {householdSize} personas
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-900">
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              {scaledContents.totalWeightLabel} aprox.
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1.5 text-zinc-800">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {line1}, {city} ({zip})
            </span>
          </div>

          {scaledContents.items.length > 0 && (
            <div className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 mb-1.5">
                Contenido ({scaledContents.totalWeightLabel})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {scaledContents.items.map((item) => (
                  <span
                    key={item.name}
                    className="rounded-md bg-white border border-zinc-200 px-2 py-0.5 text-[11px] font-semibold text-zinc-700"
                  >
                    {item.name}: <strong className="text-zinc-900">{item.weightLabel}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {!isCancelled && (
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
              {sub.status === "active" ? (
                <button
                  type="button"
                  onClick={() => onUpdate(sub.id, { status: "paused" }, "Suscripción pausada.")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pausar suscripción
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onUpdate(sub.id, { status: "active" }, "Suscripción reactivada.")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Reanudar suscripción
                </button>
              )}
              <button
                type="button"
                onClick={() => onCancel(sub.id, displayName)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-800 hover:bg-red-100"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Cancelar suscripción
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Configurador visual inline */}
      <form onSubmit={saveChanges} className="p-6 space-y-5 bg-zinc-50/50">
        {boxes.length > 0 && (
          <div>
            <span className="block text-xs font-extrabold uppercase tracking-wider text-zinc-600 mb-2">
              Cambiar tipo de caja
            </span>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {boxes.map((b) => {
                const active = b.id === boxId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={isCancelled}
                    onClick={() => setBoxId(b.id)}
                    className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all disabled:opacity-50 ${
                      active
                        ? "border-emerald-800 bg-emerald-50 ring-2 ring-emerald-700/20"
                        : "border-zinc-200 bg-white hover:border-emerald-400"
                    }`}
                  >
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-100">
                      <Image src={b.image} alt={b.name} fill sizes="40px" className="object-cover" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-zinc-900">{b.name}</p>
                      <p className="text-[11px] font-semibold text-emerald-800">
                        {formatEuro(
                          calculateSubscriptionBoxPriceCents(b.priceCents, householdSize)
                        )}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <span className="block text-xs font-extrabold uppercase tracking-wider text-zinc-600 mb-2">
              Número de personas
            </span>
            <div className="grid grid-cols-3 gap-2">
              {HOUSEHOLD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isCancelled}
                  onClick={() => setHouseholdSize(opt.value)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
                    householdSize === opt.value
                      ? "border-emerald-800 bg-emerald-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-400"
                  }`}
                >
                  <span className="block">{opt.label}</span>
                  {selectedBox && (
                    <span className="block text-[11px] opacity-85 mt-0.5">
                      {formatEuro(
                        calculateSubscriptionBoxPriceCents(selectedBox.priceCents, opt.value)
                      )}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-extrabold uppercase tracking-wider text-zinc-600 mb-2">
              Día de entrega semanal
            </span>
            <div className="grid grid-cols-6 gap-1.5">
              {DELIVERY_DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={isCancelled}
                  onClick={() => setDeliveryDay(d)}
                  className={`rounded-xl border py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
                    deliveryDay === d
                      ? "border-emerald-800 bg-emerald-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-400"
                  }`}
                >
                  {DAY_LABELS[d].short}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-bold text-zinc-700 mb-1">Dirección de entrega</label>
            <input
              type="text"
              required
              disabled={isCancelled}
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm disabled:bg-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-700 mb-1">Ciudad</label>
            <input
              type="text"
              required
              disabled={isCancelled}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm disabled:bg-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-700 mb-1">Código postal</label>
            <input
              type="text"
              required
              pattern="\d{5}"
              disabled={isCancelled}
              value={zip}
              onChange={(e) => setZip(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm disabled:bg-zinc-100"
            />
          </div>
        </div>

        {!isCancelled && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-950 disabled:opacity-50"
            >
              {saving ? "Guardando..." : "Guardar cambios"}
            </button>
          </div>
        )}
      </form>
    </article>
  );
}
