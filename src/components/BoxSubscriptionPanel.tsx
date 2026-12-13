"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Calendar, Users, PackageCheck, ArrowRight, Check, Scale } from "lucide-react";
import { formatEuro } from "@/lib/catalog";
import {
  formatPricePerKg,
  getScaledBoxContents,
  type BoxHighlight,
} from "@/data/boxes-and-recipes";
import {
  calculateSubscriptionBoxPriceCents,
  type BoxSubscription,
  type DeliveryDay,
} from "@/lib/pricing";
import type { InventoryProduct } from "@/lib/repositories/inventory";

export interface SubscriptionSelection {
  box: InventoryProduct;
  quantity: number;
  subscription: BoxSubscription;
}

interface BoxSubscriptionPanelProps {
  boxes: readonly InventoryProduct[];
  boxDescriptions: Record<string, BoxHighlight>;
  onProceedToCheckout: (selection: SubscriptionSelection) => void;
}

const HOUSEHOLD_OPTIONS: ReadonlyArray<{
  value: BoxSubscription["householdSize"];
  label: string;
  sublabel: string;
  boxesCount: number;
}> = [
  { value: "1-2", label: "1 – 2 personas", sublabel: "Tamaño Estándar (Base)", boxesCount: 1 },
  { value: "3-4", label: "3 – 4 personas", sublabel: "Tamaño Familiar (+50%)", boxesCount: 1 },
  { value: "5+", label: "5+ personas", sublabel: "Gran Hogar (×2 contenido)", boxesCount: 1 },
];

const DAY_LABELS: ReadonlyArray<{ value: DeliveryDay; label: string; short: string }> = [
  { value: "lunes", label: "Lunes", short: "Lun" },
  { value: "martes", label: "Martes", short: "Mar" },
  { value: "miercoles", label: "Miércoles", short: "Mié" },
  { value: "jueves", label: "Jueves", short: "Jue" },
  { value: "viernes", label: "Viernes", short: "Vie" },
  { value: "sabado", label: "Sábado", short: "Sáb" },
];

export function BoxSubscriptionPanel({
  boxes,
  boxDescriptions,
  onProceedToCheckout,
}: BoxSubscriptionPanelProps) {
  const [selectedBoxId, setSelectedBoxId] = useState<string>(boxes[0]?.id ?? "");
  const [householdSize, setHouseholdSize] = useState<BoxSubscription["householdSize"]>("1-2");
  const [deliveryDay, setDeliveryDay] = useState<DeliveryDay>("miercoles");

  const selectedBox = boxes.find((b) => b.id === selectedBoxId) ?? boxes[0];
  if (!selectedBox) return null;

  const householdOption =
    HOUSEHOLD_OPTIONS.find((h) => h.value === householdSize) ?? HOUSEHOLD_OPTIONS[0];
  const dayInfo = DAY_LABELS.find((d) => d.value === deliveryDay) ?? DAY_LABELS[2];
  const boxesCount = householdOption.boxesCount;
  const weeklyTotalCents = calculateSubscriptionBoxPriceCents(
    selectedBox.priceCents,
    householdSize
  );
  const scaledContents = getScaledBoxContents(selectedBox.id, householdSize);
  const hasEnoughStock = selectedBox.inStock && selectedBox.stockQty >= boxesCount;

  return (
    <section
      id="suscripcion-cajas"
      aria-labelledby="suscripcion-heading"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6"
    >
      <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-amber-50/40 shadow-sm">
        <div className="border-b border-emerald-100 px-6 py-6 sm:px-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Suscripción Semanal Flexible
          </span>
          <h2
            id="suscripcion-heading"
            className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl"
          >
            Configura tu Caja Semanal en 3 pasos
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-600 sm:text-base">
            Elige la caja que mejor se adapta a tu hogar, indica cuántas personas sois y selecciona el día fijo de reparto. Cancela o pausa cuando quieras.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12">
          {/* Columna izquierda: 3 configuradores */}
          <div className="space-y-8 lg:col-span-8">
            {/* Paso 1: Tipo de caja */}
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-emerald-900">
                1. Elige el tipo de caja
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {boxes.map((box) => {
                  const selected = box.id === selectedBox.id;
                  const info = boxDescriptions[box.id];
                  const available = box.inStock && box.stockQty > 0;
                  return (
                    <button
                      key={box.id}
                      type="button"
                      disabled={!available}
                      onClick={() => setSelectedBoxId(box.id)}
                      aria-pressed={selected}
                      className={`group flex items-center gap-3.5 rounded-2xl border p-3 text-left transition-all ${
                        selected
                          ? "border-emerald-800 bg-emerald-50/90 ring-2 ring-emerald-700/30 shadow-xs"
                          : "border-zinc-200 bg-white hover:border-emerald-400"
                      } disabled:opacity-50`}
                    >
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
                        <Image
                          src={box.image}
                          alt={box.name}
                          fill
                          sizes="64px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-extrabold text-zinc-900">
                            {box.name}
                          </span>
                          {selected && (
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-white">
                              <Check className="h-3 w-3" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-xs text-zinc-600">
                          {info?.badge || "Selección de temporada"}
                        </p>
                        <p className="mt-1 text-sm font-extrabold text-emerald-900 tabular-nums">
                          {formatEuro(box.priceCents)}{" "}
                          <span className="text-xs font-medium text-zinc-500">
                            / caja{info ? ` · ${formatPricePerKg(box.priceCents, info.baseWeightKg)}` : ""}
                          </span>
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paso 2: Número de personas */}
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-emerald-900">
                <Users className="h-4 w-4" aria-hidden="true" />
                2. ¿Para cuántas personas?
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {HOUSEHOLD_OPTIONS.map((opt) => {
                  const active = householdSize === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setHouseholdSize(opt.value)}
                      aria-pressed={active}
                      className={`rounded-2xl border px-4 py-3.5 text-left transition-all ${
                        active
                          ? "border-emerald-800 bg-emerald-900 text-white shadow-sm"
                          : "border-zinc-200 bg-white text-zinc-900 hover:border-emerald-400"
                      }`}
                    >
                      <span className="block text-sm font-extrabold">{opt.label}</span>
                      <span
                        className={`mt-0.5 block text-xs ${
                          active ? "text-emerald-100" : "text-zinc-500"
                        }`}
                      >
                        {opt.sublabel} ·{" "}
                        {formatEuro(
                          calculateSubscriptionBoxPriceCents(selectedBox.priceCents, opt.value)
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paso 3: Día de entrega semanal */}
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-emerald-900">
                <Calendar className="h-4 w-4" aria-hidden="true" />
                3. ¿Qué día quieres recibirla cada semana?
              </h3>
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {DAY_LABELS.map((day) => {
                  const active = deliveryDay === day.value;
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => setDeliveryDay(day.value)}
                      aria-pressed={active}
                      className={`rounded-xl border px-3 py-2.5 text-center text-sm font-bold transition-all ${
                        active
                          ? "border-emerald-800 bg-emerald-900 text-white shadow-sm"
                          : "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-400 hover:text-zinc-900"
                      }`}
                    >
                      <span className="hidden sm:inline">{day.label}</span>
                      <span className="sm:hidden">{day.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Columna derecha: Resumen de suscripción + paso directo a cobro */}
          <aside className="lg:col-span-4">
            <div className="flex h-full flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                  Resumen de tu suscripción
                </span>
                <div className="mt-4 flex items-center gap-3.5 border-b border-zinc-100 pb-4">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
                    <Image
                      src={selectedBox.image}
                      alt={selectedBox.name}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <div>
                    <h4 className="text-base font-extrabold text-zinc-900">{selectedBox.name}</h4>
                    <p className="text-xs text-zinc-600">
                      {boxesCount} {boxesCount === 1 ? "caja" : "cajas"} · {householdOption.label}
                    </p>
                  </div>
                </div>

                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-600">Frecuencia</dt>
                    <dd className="font-bold text-zinc-900">Cada semana</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-600">Día de entrega</dt>
                    <dd className="font-bold text-emerald-800">Todos los {dayInfo.label.toLowerCase()}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-600">Formato</dt>
                    <dd className="font-semibold text-zinc-900">
                      1 caja / semana ({householdOption.label})
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-600">Peso total aprox.</dt>
                    <dd className="inline-flex items-center gap-1 font-bold text-zinc-900">
                      <Scale className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                      {scaledContents.totalWeightLabel}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-t border-zinc-100 pt-3">
                    <dt className="text-base font-extrabold text-zinc-900">Total semanal</dt>
                    <dd className="text-right">
                      <span className="block text-2xl font-extrabold text-emerald-900 tabular-nums">
                        {formatEuro(weeklyTotalCents)}
                      </span>
                      <span className="block text-[11px] font-semibold text-zinc-500 tabular-nums">
                        ({formatPricePerKg(weeklyTotalCents, scaledContents.totalWeightKg)})
                      </span>
                    </dd>
                  </div>
                </dl>

                {scaledContents.items.length > 0 && (
                  <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                      Qué lleva esta caja ({scaledContents.totalWeightLabel})
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-zinc-700">
                      {scaledContents.items.map((item) => (
                        <li key={item.name} className="flex items-center justify-between gap-2">
                          <span>• {item.name}</span>
                          <span className="font-bold text-zinc-900 tabular-nums">
                            {item.weightLabel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="mt-6">
                {!hasEnoughStock && (
                  <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                    Stock disponible insuficiente para {boxesCount} cajas ({selectedBox.stockQty} en stock).
                  </p>
                )}
                <button
                  type="button"
                  disabled={!hasEnoughStock}
                  onClick={() =>
                    onProceedToCheckout({
                      box: selectedBox,
                      quantity: boxesCount,
                      subscription: {
                        householdSize,
                        deliveryDay,
                      },
                    })
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3.5 text-sm font-bold text-white shadow-md transition-all hover:bg-emerald-950 active:scale-[0.99] disabled:bg-zinc-300"
                >
                  Continuar al cobro
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <p className="mt-2.5 text-center text-xs text-zinc-500">
                  Paso siguiente: dirección de envío y pago seguro con Stripe.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
