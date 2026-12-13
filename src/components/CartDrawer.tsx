"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import { X, Plus, Minus, Trash2, ShoppingBag } from "lucide-react";
import { formatEuro } from "@/lib/catalog";
import type { BoxSubscription } from "@/lib/pricing";
import { CheckoutForm, type CartEntry } from "./CheckoutForm";

interface CartDrawerProps {
  open: boolean;
  step: "cart" | "checkout";
  onStepChange: (step: "cart" | "checkout") => void;
  subscription?: BoxSubscription | null;
  items: readonly CartEntry[];
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onClearCart: () => void;
}

export function CartDrawer({
  open,
  step,
  onStepChange,
  subscription,
  items,
  onClose,
  onUpdateQty,
  onRemove,
  onClearCart,
}: CartDrawerProps) {

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalCents = items.reduce((acc, item) => acc + item.priceCents * item.quantity, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Carrito de compra"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-emerald-800" aria-hidden="true" />
            <h2 className="text-lg font-bold text-zinc-900">
              {step === "cart" ? "Tu Cesta Fresca" : "Finalizar Pedido"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              onStepChange("cart");
              onClose();
            }}
            aria-label="Cerrar carrito"
            className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {step === "checkout" ? (
            <CheckoutForm
              items={items}
              totalCents={totalCents}
              subscription={subscription}
              onBack={() => onStepChange("cart")}
              onSuccess={() => {
                onClearCart();
              }}
            />
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="h-12 w-12 text-zinc-300 mb-3" aria-hidden="true" />
              <p className="text-base font-semibold text-zinc-800">Tu cesta está vacía</p>
              <p className="mt-1 text-sm text-zinc-600">
                Añade fruta, verdura o cajas semanales para comenzar tu pedido.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200">
              {items.map((item) => (
                <li key={item.productId} className="flex items-center gap-3 py-4">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
                    <Image
                      src={item.image}
                      alt={item.name}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-bold text-zinc-900">{item.name}</p>
                    <p className="text-xs text-zinc-600">
                      {formatEuro(item.priceCents)} / {item.unit}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.productId, -1)}
                        aria-label={`Quitar una unidad de ${item.name}`}
                        className="rounded-lg border border-zinc-300 p-1 text-zinc-700 hover:bg-zinc-100"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="text-sm font-semibold tabular-nums px-1">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.productId, 1)}
                        aria-label={`Añadir una unidad de ${item.name}`}
                        className="rounded-lg border border-zinc-300 p-1 text-zinc-700 hover:bg-zinc-100"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className="text-sm font-bold text-zinc-900 tabular-nums">
                      {formatEuro(item.priceCents * item.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(item.productId)}
                      aria-label={`Eliminar ${item.name} del carrito`}
                      className="text-zinc-500 hover:text-red-700 p-1"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {step === "cart" && items.length > 0 && (
          <div className="border-t border-zinc-200 bg-zinc-50 px-5 py-4 space-y-3">
            <div className="flex items-center justify-between text-base font-bold text-zinc-900">
              <span>Total estimado</span>
              <span className="tabular-nums">{formatEuro(totalCents)}</span>
            </div>
            <p className="text-xs text-zinc-600">
              El importe final se verifica automáticamente contra el catálogo oficial en servidor.
            </p>
            <button
              type="button"
              onClick={() => onStepChange("checkout")}
              className="w-full rounded-xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-900 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              Tramitar Pedido Seguro
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
