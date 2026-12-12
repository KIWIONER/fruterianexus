import Stripe from "stripe";

let stripeSingleton: Stripe | null = null;

export function getStripeServer(): Stripe {
  if (stripeSingleton) return stripeSingleton;

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Falta la variable de entorno obligatoria STRIPE_SECRET_KEY.");
  }

  stripeSingleton = new Stripe(secretKey, {
    typescript: true,
  });
  return stripeSingleton;
}

/**
 * Registro idempotente en memoria para Fase 1 (en Fase 2 se respalda en tabla `stripe_events` de PostgreSQL).
 */
const processedWebhookEvents = new Set<string>();

export function hasProcessedStripeEvent(eventId: string): boolean {
  return processedWebhookEvents.has(eventId);
}

export function markStripeEventProcessed(eventId: string): void {
  processedWebhookEvents.add(eventId);
}

export function resetProcessedStripeEventsForTests(): void {
  processedWebhookEvents.clear();
}
