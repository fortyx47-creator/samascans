import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getConnectionString } from "@netlify/database";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema> & { $client: Pool };

/**
 * Resolve the Postgres connection string at request time.
 * An explicit DATABASE_URL wins; otherwise the managed Netlify Database
 * connection (NETLIFY_DB_URL) is used.
 */
function resolveDatabaseUrl(): { url: string; managed: boolean } {
  const explicit = process.env.DATABASE_URL;
  if (explicit) return { url: explicit, managed: false };

  try {
    return { url: getConnectionString(), managed: true };
  } catch {
    throw new Error(
      "No database configured: set DATABASE_URL or enable Netlify Database for this site."
    );
  }
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: Database;
};

function createPool(): Pool {
  const { url, managed } = resolveDatabaseUrl();

  const isLocalHost = url.includes("127.0.0.1") || url.includes("localhost");

  const needsSsl =
    !isLocalHost &&
    (managed ||
      url.includes("sslmode=require") ||
      url.includes("neon.tech") ||
      url.includes("supabase") ||
      url.includes("aiven") ||
      process.env.PGSSLMODE === "require");

  return new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 6000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
}

export function getPool(): Pool {
  // Reuse pool across both dev HMR and warm serverless invocations
  if (!globalForDb.__arenaNextJsPostgresqlPool) {
    globalForDb.__arenaNextJsPostgresqlPool = createPool();
  }
  return globalForDb.__arenaNextJsPostgresqlPool;
}

function getDb(): Database {
  if (!globalForDb.__arenaNextJsPostgresqlDb) {
    globalForDb.__arenaNextJsPostgresqlDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__arenaNextJsPostgresqlDb;
}

/**
 * Lazily-initialised Drizzle client. The connection is only created on first
 * use, so importing this module during `next build` (page data collection)
 * does not require database credentials.
 */
export const db = new Proxy({} as Database, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});
