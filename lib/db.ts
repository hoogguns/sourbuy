import "server-only";
import postgres from "postgres";

/**
 * One lazily-created connection pool per server process.
 * Supabase's pooler (port 6543, transaction mode) does not support prepared
 * statements, hence prepare:false.
 */
type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __sourbuySql?: Sql };

export function db(): Sql {
  if (!g.__sourbuySql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not configured");
    g.__sourbuySql = postgres(url, {
      prepare: false,
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: url.includes("localhost") ? false : "require",
    });
  }
  return g.__sourbuySql;
}

/**
 * Typed transaction helper. postgres.js's TransactionSql type drops the call
 * signature under recent TypeScript versions, so we re-expose it as Sql.
 */
export async function transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
  return (await db().begin((tx) => fn(tx as unknown as Sql))) as unknown as T;
}
