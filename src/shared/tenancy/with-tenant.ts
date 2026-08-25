import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Tenant context must be set with set_config(..., is_local => true) inside the
 * transaction: with PgBouncer in transaction mode a session-level SET would leak
 * into the next request sharing the pooled connection.
 */
export function withTenant<T>(
  db: Database,
  coachId: string,
  run: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_coach_id', ${coachId}, true)`);
    return run(tx);
  });
}
