import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const isLocalHost =
  databaseUrl.includes("127.0.0.1") || databaseUrl.includes("localhost");

const needsSsl =
  !isLocalHost &&
  (databaseUrl.includes("sslmode=require") ||
    databaseUrl.includes("neon.tech") ||
    databaseUrl.includes("supabase") ||
    databaseUrl.includes("aiven") ||
    process.env.PGSSLMODE === "require");

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 6000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

// Reuse pool across both dev HMR and warm serverless invocations (Netlify / Edge)
globalForDb.__arenaNextJsPostgresqlPool = pool;

export const db = drizzle(pool, { schema });
