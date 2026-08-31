import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Database } from '../../shared/db/client.js';
import {
  athleteInvites,
  athleteProfiles,
  coachAthleteRelations,
  coachProfiles,
  users,
} from '../../shared/db/schema/index.js';
import type { relationStatusSchema } from '../../shared/domain/enums.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';

type Db = Database | Transaction;
type RelationStatus = z.infer<typeof relationStatusSchema>;

type AthleteProfilePatch = Partial<
  Pick<
    typeof athleteProfiles.$inferInsert,
    | 'goal'
    | 'experienceLevel'
    | 'unitSystem'
    | 'bodyweightKg'
    | 'restrictions'
    | 'gender'
    | 'videoPerformerPref'
  >
>;

const ownProfileSelection = {
  goal: athleteProfiles.goal,
  experienceLevel: athleteProfiles.experienceLevel,
  unitSystem: athleteProfiles.unitSystem,
  gender: athleteProfiles.gender,
  videoPerformerPref: athleteProfiles.videoPerformerPref,
  onboardingCompleted: athleteProfiles.onboardingCompleted,
};

const athleteSelection = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  status: coachAthleteRelations.status,
  goal: athleteProfiles.goal,
  experienceLevel: athleteProfiles.experienceLevel,
  unitSystem: athleteProfiles.unitSystem,
  bodyweightKg: athleteProfiles.bodyweightKg,
  restrictions: athleteProfiles.restrictions,
  startedAt: coachAthleteRelations.startedAt,
  terminatedAt: coachAthleteRelations.terminatedAt,
};

export function createAthleteRepository() {
  return {
    listForCoach(tx: Db, coachId: string, status?: RelationStatus) {
      return tx
        .select(athleteSelection)
        .from(coachAthleteRelations)
        .innerJoin(users, eq(users.id, coachAthleteRelations.athleteId))
        .innerJoin(athleteProfiles, eq(athleteProfiles.userId, coachAthleteRelations.athleteId))
        .where(
          status
            ? and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.status, status))
            : eq(coachAthleteRelations.coachId, coachId),
        )
        .orderBy(desc(coachAthleteRelations.startedAt));
    },

    async findForCoach(tx: Db, coachId: string, athleteId: string, status?: RelationStatus) {
      const [row] = await tx
        .select(athleteSelection)
        .from(coachAthleteRelations)
        .innerJoin(users, eq(users.id, coachAthleteRelations.athleteId))
        .innerJoin(athleteProfiles, eq(athleteProfiles.userId, coachAthleteRelations.athleteId))
        .where(
          status
            ? and(
                eq(coachAthleteRelations.coachId, coachId),
                eq(coachAthleteRelations.athleteId, athleteId),
                eq(coachAthleteRelations.status, status),
              )
            : and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.athleteId, athleteId)),
        )
        .limit(1);

      return row;
    },

    async updateProfile(tx: Db, athleteId: string, patch: AthleteProfilePatch) {
      await tx
        .update(athleteProfiles)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(athleteProfiles.userId, athleteId));
    },

    async findOwnProfile(tx: Db, athleteId: string) {
      const [row] = await tx
        .select(ownProfileSelection)
        .from(athleteProfiles)
        .where(eq(athleteProfiles.userId, athleteId))
        .limit(1);

      return row;
    },

    async terminate(tx: Db, coachId: string, athleteId: string) {
      await tx
        .update(coachAthleteRelations)
        .set({ status: 'terminated', terminatedAt: new Date() })
        .where(
          and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.athleteId, athleteId)),
        );

    },

    async countActiveRelations(tx: Db, coachId: string) {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(coachAthleteRelations)
        .where(and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.status, 'active')));

      return row?.count ?? 0;
    },

    async findActiveCoachPayment(tx: Db, athleteId: string) {
      const [row] = await tx
        .select({
          coachDisplayName: users.displayName,
          pixKey: coachProfiles.pixKey,
          pixKeyType: coachProfiles.pixKeyType,
          monthlyPriceCents: coachProfiles.monthlyPriceCents,
          paymentNotes: coachProfiles.paymentNotes,
        })
        .from(coachAthleteRelations)
        .innerJoin(coachProfiles, eq(coachProfiles.userId, coachAthleteRelations.coachId))
        .innerJoin(users, eq(users.id, coachProfiles.userId))
        .where(
          and(
            eq(coachAthleteRelations.athleteId, athleteId),
            eq(coachAthleteRelations.status, 'active'),
          ),
        )
        .limit(1);

      return row;
    },

    async getMaxAthletes(tx: Db, coachId: string) {
      const [row] = await tx
        .select({ maxAthletes: coachProfiles.maxAthletes })
        .from(coachProfiles)
        .where(eq(coachProfiles.userId, coachId))
        .limit(1);

      return row?.maxAthletes ?? null;
    },

    async createInvite(
      tx: Db,
      input: { coachId: string; tokenHash: string; email: string | null; expiresAt: Date },
    ) {
      const [row] = await tx.insert(athleteInvites).values(input).returning();

      return row!;
    },

    listPendingInvites(tx: Db, coachId: string) {
      return tx
        .select({
          id: athleteInvites.id,
          email: athleteInvites.email,
          expiresAt: athleteInvites.expiresAt,
          createdAt: athleteInvites.createdAt,
        })
        .from(athleteInvites)
        .where(and(eq(athleteInvites.coachId, coachId), isNull(athleteInvites.acceptedAt)))
        .orderBy(desc(athleteInvites.createdAt));
    },

    async findDisplayName(tx: Db, userId: string) {
      const [row] = await tx
        .select({ displayName: users.displayName })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      return row?.displayName ?? null;
    },

    async deletePendingInvite(tx: Db, coachId: string, inviteId: string) {
      const rows = await tx
        .delete(athleteInvites)
        .where(
          and(
            eq(athleteInvites.id, inviteId),
            eq(athleteInvites.coachId, coachId),
            isNull(athleteInvites.acceptedAt),
          ),
        )
        .returning({ id: athleteInvites.id });

      return rows.length > 0;
    },
  };
}

export type AthleteRepository = ReturnType<typeof createAthleteRepository>;
