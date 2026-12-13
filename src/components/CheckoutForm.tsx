"use client";

import React, { useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, CardElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { Lock, CheckCircle2, AlertCircle, ArrowLeft, CalendarClock } from "lucide-react";
import { formatEuro } from "@/lib/catalog";
import type { BoxSubscription } from "@/lib/pricing";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

export interface CartEntry {
  productId: string;
  name: string;
  priceCents: number;
  unit: string;
  image: string;
  quantity: number;
}

type CheckoutStatus =
  | "idle"
  | "creating_intent"
  | "awaiting_payment"
  | "succeeded"
  | "failed";

interface InnerCheckoutProps {
  items: readonly CartEntry[];
  totalCents: number;
  subscription?: BoxSubscription | null;
  defaultCustomer?: {
    name?: string;
    email?: string;
    address?: string;
    city?: string;
    zip?: string;
  };
  onBack: () => void;
  onSuccess: () => void;
}

function InnerCheckoutForm({
  items,
  totalCents,
  subscription,
  defaultCustomer,
  onBack,
  onSuccess,
}: InnerCheckoutProps) {
  const stripe = useStripe();
  const elements = useElements();

  const [name, setName] = useState(defaultCustomer?.name ?? "");
  const [email, setEmail] = useState(defaultCustomer?.email ?? "");
  const [address, setAddress] = useState(defaultCustomer?.address ?? "");
  const [city, setCity] = useState(defaultCustomer?.city ?? "");
  const [zip, setZip] = useState(defaultCustomer?.zip ?? "");
  const [status, setStatus] = useState<CheckoutStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedTotalCents, setVerifiedTotalCents] = useState<number>(totalCents);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatus("creating_intent");

    try {
      const response = await fetch("/api/create-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          customer: {
            name,
            email: email || undefined,
            address_line1: address,
            address_city: city,
            address_zip: zip,
          },
          ...(subscription ? { subscription } : {}),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo validar el pedido en servidor.");
      }

      if (typeof data.amountCents === "number") {
        setVerifiedTotalCents(data.amountCents);
      }

      if (!stripe || !elements) {
        throw new Error(
          "Stripe no está inicializado. Configura NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY."
        );
      }

      const cardElement = elements.getElement(CardElement);
      if (!cardElement) {
        throw new Error("No se encontró el campo de tarjeta.");
      }

      setStatus("awaiting_payment");
      const result = await stripe.confirmCardPayment(data.clientSecret, {
        payment_method: {
          card: cardElement,
          billing_details: { name, email: email || undefined },
        },
      });

      if (result.error) {
        throw new Error(result.error.message || "El pago fue rechazado.");
      }

      if (result.paymentIntent?.status === "succeeded") {
        setStatus("succeeded");
        onSuccess();
      }
    } catch (err) {
      setStatus("failed");
      setErrorMessage(err instanceof Error ? err.message : "Error inesperado en el pago.");
    }
  }

  if (status === "succeeded") {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <CheckCircle2 className="h-14 w-14 text-emerald-700 mb-3" aria-hidden="true" />
        <h3 className="text-xl font-bold text-zinc-900">¡Pedido recibido!</h3>
        <p className="mt-2 text-sm text-zinc-700 max-w-xs">
          Tu pago de <strong>{formatEuro(verifiedTotalCents)}</strong> se ha procesado. Recibirás
          la confirmación en cuanto el webhook valide la operación.
        </p>
      </div>
    );
  }

  const isBusy = status === "creating_intent" || status === "awaiting_payment";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 hover:text-emerald-950 focus:outline-none focus:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Volver al carrito
      </button>

      {subscription && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          <CalendarClock className="h-4 w-4 shrink-0 text-emerald-800" aria-hidden="true" />
          <span>
            Suscripción semanal · {subscription.householdSize} personas · Entrega cada{" "}
            <strong className="capitalize">{subscription.deliveryDay}</strong>
          </span>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <label htmlFor="chk-name" className="block text-xs font-semibold text-zinc-800 mb-1">
            Nombre completo
          </label>
          <input
            id="chk-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="María García"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        <div>
          <label htmlFor="chk-email" className="block text-xs font-semibold text-zinc-800 mb-1">
            Email (para recibo)
          </label>
          <input
            id="chk-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="maria@ejemplo.com"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        <div>
          <label htmlFor="chk-address" className="block text-xs font-semibold text-zinc-800 mb-1">
            Dirección de entrega
          </label>
          <input
            id="chk-address"
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Calle Mayor 12, 3º B"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="chk-city" className="block text-xs font-semibold text-zinc-800 mb-1">
              Ciudad
            </label>
            <input
              id="chk-city"
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Madrid"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
          <div>
            <label htmlFor="chk-zip" className="block text-xs font-semibold text-zinc-800 mb-1">
              Código Postal
            </label>
            <input
              id="chk-zip"
              type="text"
              required
              pattern="\d{5}"
              value={zip}
              onChange={(e) => setZip(e.target.value)}
              placeholder="28013"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-zinc-800 mb-1">
            Tarjeta de pago
          </span>
          <div className="rounded-xl border border-zinc-300 bg-white px-3 py-3">
            {stripePromise ? (
              <CardElement
                options={{
                  style: {
                    base: {
                      fontSize: "15px",
                      color: "#18181b",
                      "::placeholder": { color: "#71717a" },
                    },
                  },
                }}
              />
            ) : (
              <p className="text-xs text-amber-800">
                Configura <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> en <code>.env.local</code>{" "}
                para activar la pasarela Stripe.
              </p>
            )}
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={isBusy || !stripePromise}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50 transition-colors"
      >
        <Lock className="h-4 w-4" aria-hidden="true" />
        {status === "creating_intent"
          ? "Validando precios en servidor..."
          : status === "awaiting_payment"
          ? "Confirmando pago..."
          : `Pagar ${formatEuro(totalCents)}`}
      </button>
    </form>
  );
}

export function CheckoutForm(props: InnerCheckoutProps) {
  return (
    <Elements stripe={stripePromise}>
      <InnerCheckoutForm {...props} />
    </Elements>
  );
}
