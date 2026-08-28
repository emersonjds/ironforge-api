import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import {
  coachAthleteRelations,
  coachPaymentAudit,
  coachProfiles,
  users,
} from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';

type Db = Database | Transaction;

type CoachProfilePatch = Partial<
  Pick<
    typeof coachProfiles.$inferInsert,
    | 'bio'
    | 'cref'
    | 'specialties'
    | 'maxAthletes'
    | 'slug'
    | 'pixKey'
    | 'pixKeyType'
    | 'monthlyPriceCents'
    | 'paymentNotes'
  >
> & { displayName?: string };

export function createCoachRepository(db: Database) {
  return {
    async findById(tx: Db, coachId: string) {
      const [row] = await tx
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          slug: coachProfiles.slug,
          bio: coachProfiles.bio,
          cref: coachProfiles.cref,
          specialties: coachProfiles.specialties,
          maxAthletes: coachProfiles.maxAthletes,
          pixKey: coachProfiles.pixKey,
          pixKeyType: coachProfiles.pixKeyType,
          monthlyPriceCents: coachProfiles.monthlyPriceCents,
          paymentNotes: coachProfiles.paymentNotes,
          createdAt: users.createdAt,
        })
        .from(coachProfiles)
        .innerJoin(users, eq(users.id, coachProfiles.userId))
        .where(eq(coachProfiles.userId, coachId))
        .limit(1);

      return row;
    },

    async isSlugTaken(tx: Db, slug: string, excludeCoachId: string) {
      // Goes through a security definer function because the answer lives in
      // other tenants' rows, which row level security correctly hides. The
      // function returns only a boolean, and the slug is already public.
      const rows = await tx.execute<{ taken: boolean }>(
        sql`select is_coach_slug_taken(${slug}, ${excludeCoachId}::uuid) as taken`,
      );

      return Boolean(rows[0]?.taken);
    },

    async countActiveAthletes(tx: Db, coachId: string) {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(coachAthleteRelations)
        .where(
          and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.status, 'active')),
        );

      return row?.count ?? 0;
    },

    async update(tx: Db, coachId: string, patch: CoachProfilePatch) {
      const { displayName, ...profilePatch } = patch;

      if (displayName !== undefined) {
        await tx.update(users).set({ displayName, updatedAt: new Date() }).where(eq(users.id, coachId));
      }

      if (Object.keys(profilePatch).length === 0) return;

      const touchesPayment =
        'pixKey' in profilePatch ||
        'pixKeyType' in profilePatch ||
        'monthlyPriceCents' in profilePatch;

      const [before] = touchesPayment
        ? await tx
            .select({
              pixKey: coachProfiles.pixKey,
              pixKeyType: coachProfiles.pixKeyType,
              monthlyPriceCents: coachProfiles.monthlyPriceCents,
            })
            .from(coachProfiles)
            .where(eq(coachProfiles.userId, coachId))
            .limit(1)
        : [];

      await tx
        .update(coachProfiles)
        .set({ ...profilePatch, updatedAt: new Date() })
        .where(eq(coachProfiles.userId, coachId));

      if (!before) return;

      const next = {
        pixKey: 'pixKey' in profilePatch ? (profilePatch.pixKey ?? null) : before.pixKey,
        pixKeyType: 'pixKeyType' in profilePatch ? (profilePatch.pixKeyType ?? null) : before.pixKeyType,
        monthlyPriceCents:
          'monthlyPriceCents' in profilePatch
            ? (profilePatch.monthlyPriceCents ?? null)
            : before.monthlyPriceCents,
      };

      const unchanged =
        next.pixKey === before.pixKey &&
        next.pixKeyType === before.pixKeyType &&
        next.monthlyPriceCents === before.monthlyPriceCents;

      if (unchanged) return;

      await tx.insert(coachPaymentAudit).values({
        coachId,
        changedBy: coachId,
        previousPixKey: before.pixKey,
        previousPixKeyType: before.pixKeyType,
        previousMonthlyPriceCents: before.monthlyPriceCents,
        newPixKey: next.pixKey,
        newPixKeyType: next.pixKeyType,
        newMonthlyPriceCents: next.monthlyPriceCents,
      });
    },

    async findBySlug(slug: string) {
      const [row] = await db
        .select({
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          bio: coachProfiles.bio,
          cref: coachProfiles.cref,
          specialties: coachProfiles.specialties,
        })
        .from(coachProfiles)
        .innerJoin(users, eq(users.id, coachProfiles.userId))
        .where(eq(coachProfiles.slug, slug))
        .limit(1);

      return row;
    },
  };
}

export type CoachRepository = ReturnType<typeof createCoachRepository>;
