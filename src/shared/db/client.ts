import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';

export type Database = ReturnType<typeof createDatabase>['db'];

/**
 * Poolers in transaction mode (Neon, Supabase, PgBouncer) hand each statement to a
 * different backend connection, so a prepared statement is never found where it was
 * declared. Detecting the pooler from the host keeps local Postgres on the fast path.
 */
export function isTransactionPooler(url: string): boolean {
  try {
    const { hostname, searchParams } = new URL(url);

    return (
      hostname.includes('-pooler.') ||
      hostname.includes('pooler.supabase') ||
      hostname.startsWith('pgbouncer.') ||
      searchParams.get('pgbouncer') === 'true'
    );
  } catch {
    return false;
  }
}

const STATEMENT_TIMEOUT_MS = 30_000;

/**
 * `sslmode=require` only encrypts; it accepts any certificate, so a
 * man-in-the-middle can still terminate the TLS session. `verify-full`
 * checks the certificate chain and the hostname, which is what actually
 * stops that. The local docker postgres used in development has no TLS at
 * all, so this only applies once we are running in production.
 */
export function createDatabase(url: string, max = 10, isProduction = false) {
  const client = postgres(url, {
    max,
    prepare: !isTransactionPooler(url),
    ssl: isProduction ? 'verify-full' : false,
    connection: { statement_timeout: STATEMENT_TIMEOUT_MS },
  });
  const db = drizzle(client, { schema });

  return { db, client };
}
