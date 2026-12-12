import type { InventoryProduct } from "@/lib/repositories/inventory";

const BASE_URL = "https://fruterianexus.agencialquimia.com";

export function buildStoreJsonLd(products: readonly InventoryProduct[]) {
  const groceryStore = {
    "@context": "https://schema.org",
    "@type": "GroceryStore",
    name: "Frutería Nexus",
    url: BASE_URL,
    telephone: "+34 604 051 111",
    priceRange: "€",
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
        opens: "09:00",
        closes: "20:30",
      },
    ],
  };

  const productSchemas = products.slice(0, 20).map((p) => ({
    "@context": "https://schema.org",
    "@type": "Product",
    sku: p.id,
    name: p.name,
    category: p.category,
    image: p.image.startsWith("http") ? p.image : `${BASE_URL}${p.image}`,
    offers: {
      "@type": "Offer",
      priceCurrency: "EUR",
      price: (p.priceCents / 100).toFixed(2),
      availability:
        p.inStock && p.stockQty > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
    },
  }));

  const faqPage = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "¿Cuánto tarda el reparto de Frutería Nexus?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Entregamos en menos de 24 horas de lunes a sábado entre las 09:00 y las 20:30.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo se valida el stock y el pago?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "El stock y los precios se verifican en tiempo real en servidor y el pago se procesa de forma segura mediante Stripe.",
        },
      },
    ],
  };

  return { groceryStore, productSchemas, faqPage };
}
