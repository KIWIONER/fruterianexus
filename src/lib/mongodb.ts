import dns from "node:dns";
import { MongoClient, type Db } from "mongodb";

if (process.platform === "win32") {
  try {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  } catch {
    // Ignorar si no se permite modificar resolvers DNS
  }
}

declare global {
  var __mongoClientPromise: Promise<MongoClient> | undefined;
}

async function resolveSrvToStandardUri(srvUri: string): Promise<string> {
  const parsed = new URL(srvUri);
  const host = parsed.hostname;
  const resolver = new dns.promises.Resolver();
  resolver.setServers(["8.8.8.8", "1.1.1.1"]);

  const srvRecords = await resolver.resolveSrv(`_mongodb._tcp.${host}`);
  const hosts = srvRecords.map((r) => `${r.name}:${r.port}`).join(",");

  let txtParams = "";
  try {
    const txtRecords = await resolver.resolveTxt(host);
    txtParams = txtRecords.flat().join("&");
  } catch {
    // TXT opcional
  }

  const params = new URLSearchParams(txtParams);
  parsed.searchParams.forEach((value, key) => params.set(key, value));
  if (!params.has("tls") && !params.has("ssl")) {
    params.set("tls", "true");
  }

  const auth = parsed.username
    ? `${parsed.username}:${parsed.password}@`
    : "";
  const dbPath = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "/";
  return `mongodb://${auth}${hosts}${dbPath}?${params.toString()}`;
}

async function connectWithSrvFallback(uri: string): Promise<MongoClient> {
  try {
    const client = new MongoClient(uri);
    return await client.connect();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (uri.startsWith("mongodb+srv://") && /querySrv|ECONNREFUSED|EREFUSED/i.test(message)) {
      const standardUri = await resolveSrvToStandardUri(uri);
      const fallbackClient = new MongoClient(standardUri);
      return await fallbackClient.connect();
    }
    throw err;
  }
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Falta la variable de entorno obligatoria MONGODB_URI.");
  }

  if (!global.__mongoClientPromise) {
    global.__mongoClientPromise = connectWithSrvFallback(uri).catch((err) => {
      global.__mongoClientPromise = undefined;
      throw err;
    });
  }
  return global.__mongoClientPromise;
}

export async function getMongoDb(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB_NAME || "mdb-fruterianexus";
  return client.db(dbName);
}
