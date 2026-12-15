import { and, eq, gt, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { leads } from '../../shared/db/schema/index.js';

export type NewLead = typeof leads.$inferInsert;

export const createLeadsRepository = (db: Database) => ({
  insertUnlessRecent: (lead: NewLead) =>
    db.transaction(async (tx) => {
      // No tenant here, but still the restricted role, so the leads policies hold.
      await tx.execute(sql`set local role ironforge_app`);
      const [recent] = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.email, lead.email), gt(leads.createdAt, sql`now() - interval '24 hours'`)))
        .limit(1);
      if (recent) return null;
      const [created] = await tx.insert(leads).values(lead).returning({ id: leads.id });
      return created?.id ?? null;
    }),
});

export type LeadsRepository = ReturnType<typeof createLeadsRepository>;
