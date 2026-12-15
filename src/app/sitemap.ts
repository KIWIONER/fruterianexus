import type { MetadataRoute } from "next";
import { getInventoryRepository } from "@/lib/repositories/inventory";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://fruterianexus.agencialquimia.com";
  const products = await getInventoryRepository().listActiveProducts();

  return [
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    ...products.slice(0, 50).map((p) => ({
      url: `${baseUrl}/#producto-${encodeURIComponent(p.id)}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
  ];
}
