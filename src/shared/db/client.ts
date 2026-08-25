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

export function createDatabase(url: string, max = 10) {
  const client = postgres(url, { max, prepare: !isTransactionPooler(url) });
  const db = drizzle(client, { schema });

  return { db, client };
}
