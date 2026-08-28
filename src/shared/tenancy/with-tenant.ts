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
    // Dropping to ironforge_app is what makes the policies apply at all: the
    // connected user owns the tables, and an owner is exempt from its own
    // policies. LOCAL so it unwinds with the transaction and never leaks
    // through a pooled connection.
    await tx.execute(sql`set local role ironforge_app`);
    await tx.execute(sql`select set_config('app.current_coach_id', ${coachId}, true)`);
    return run(tx);
  });
}
