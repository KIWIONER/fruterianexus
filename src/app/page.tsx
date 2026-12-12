import { getInventoryRepository } from "@/lib/repositories/inventory";
import { buildStoreJsonLd } from "@/lib/seo-jsonld";
import { StorefrontClient } from "@/components/StorefrontClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const products = await getInventoryRepository().listActiveProducts();
  const { groceryStore, productSchemas, faqPage } = buildStoreJsonLd(products);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([groceryStore, faqPage, ...productSchemas]).replace(/</g, "\\u003c"),
        }}
      />
      <StorefrontClient products={products} />
    </>
  );
}
