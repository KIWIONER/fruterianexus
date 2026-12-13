/**
 * Script idempotente de inicialización de índices y seed del catálogo hacia MongoDB.
 * Uso: node scripts/seed-catalog.mjs
 */
import dns from "node:dns";
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB_NAME || "fruteria_nexus";

if (uri && uri.startsWith("mongodb+srv://") && process.platform === "win32") {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
}

if (!uri) {
  console.error("Falta MONGODB_URI en el entorno.");
  process.exit(1);
}

const catalogPath = path.join(process.cwd(), "src", "lib", "catalog.ts");
const source = fs.readFileSync(catalogPath, "utf8");
const match = source.match(/CATALOG:\s*readonly\s*Product\[\]\s*=\s*(\[[\s\S]*?\])\s*as const;/);
if (!match) {
  console.error("No se pudo extraer CATALOG de src/lib/catalog.ts");
  process.exit(1);
}

const catalog = JSON.parse(match[1]);
const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db(dbName);

  // Índices críticos de integridad e idempotencia
  await db.collection("products").createIndex({ id: 1 }, { unique: true });
  await db.collection("customers").createIndex({ email: 1 }, { unique: true, sparse: true });
  await db.collection("orders").createIndex({ id: 1 }, { unique: true });
  await db.collection("orders").createIndex({ stripePaymentIntentId: 1 }, { unique: true, sparse: true });
  await db.collection("stripe_events").createIndex({ eventId: 1 }, { unique: true });
  await db.collection("supplier_invoices").createIndex({ fileHash: 1 }, { unique: true });
  await db.collection("audit_logs").createIndex({ entityType: 1, entityId: 1, createdAt: -1 });

  const ops = catalog.map((p) => ({
    updateOne: {
      filter: { id: p.id },
      update: {
        $set: {
          name: p.name,
          category: p.category,
          unit: p.unit,
          priceCents: p.priceCents,
          image: p.image,
          isActive: true,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          id: p.id,
          stockQty: 50,
          inStock: true,
        },
      },
      upsert: true,
    },
  }));

  await db.collection("products").bulkWrite(ops);
  console.log(`Seed MongoDB completado: ${catalog.length} productos e índices creados.`);
} finally {
  await client.close();
}
