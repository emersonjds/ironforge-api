import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { leads } from '../../shared/db/schema/index.js';

export type NewLead = typeof leads.$inferInsert;

export const createLeadsRepository = (db: Database) => ({
  insertUnlessRecent: (lead: NewLead) =>
    db.transaction(async (tx) => {
      // No tenant here, but still the restricted role, so the leads policies hold.
      await tx.execute(sql`set local role ironforge_app`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(lower(${lead.email})))`);
      const [recent] = await tx.execute<{ taken: boolean }>(
        sql`select lead_recently_received(${lead.email}) as taken`,
      );
      if (recent?.taken) return null;
      const id = randomUUID();
      await tx.insert(leads).values({ ...lead, id });
      return id;
    }),
});

export type LeadsRepository = ReturnType<typeof createLeadsRepository>;
