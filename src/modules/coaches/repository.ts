import { and, asc, eq, exists, gte, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import {
  assignedPlans,
  coachAthleteRelations,
  coachPaymentAudit,
  coachProfiles,
  exercises,
  sessions,
  setLogs,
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

const instant = (now: Date) => sql`${now.toISOString()}::timestamptz`;

const localNow = (now: Date, timeZone: string) => sql`(${instant(now)} at time zone ${timeZone}::text)`;

const localStartOf = (unit: 'day' | 'week', now: Date, timeZone: string) =>
  sql`(date_trunc(${unit}::text, ${localNow(now, timeZone)}) at time zone ${timeZone}::text)`;

const activeAthleteIds = (tx: Db, coachId: string) =>
  tx
    .select({ athleteId: coachAthleteRelations.athleteId })
    .from(coachAthleteRelations)
    .where(and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.status, 'active')));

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
        .where(and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.status, 'active')));

      return row?.count ?? 0;
    },

    async sessionTotals(tx: Db, coachId: string, now: Date, timeZone: string) {
      const endedToday = sql`${sessions.endedAt} >= ${localStartOf('day', now, timeZone)}`;
      const [row] = await tx
        .select({
          sessionsToday: sql<number>`(count(*) filter (where ${endedToday}))::int`,
          athletesToday: sql<number>`(count(distinct ${sessions.athleteId}) filter (where ${endedToday}))::int`,
          athletesThisWeek: sql<number>`count(distinct ${sessions.athleteId})::int`,
        })
        .from(sessions)
        .where(
          and(
            inArray(sessions.athleteId, activeAthleteIds(tx, coachId)),
            isNull(sessions.deletedAt),
            gte(sessions.endedAt, localStartOf('week', now, timeZone)),
          ),
        );

      return row ?? { sessionsToday: 0, athletesToday: 0, athletesThisWeek: 0 };
    },

    plansEnding(tx: Db, coachId: string, now: Date, timeZone: string, limit = 10) {
      const endDate = sql`(${assignedPlans.startDate} + ${assignedPlans.weeks} * 7 - 1)`;
      const today = sql`(${localNow(now, timeZone)})::date`;

      return tx
        .select({
          assignmentId: assignedPlans.id,
          athleteId: assignedPlans.athleteId,
          athleteName: users.displayName,
          planName: assignedPlans.name,
          endDate: sql<string>`${endDate}::text`,
        })
        .from(assignedPlans)
        .innerJoin(users, eq(users.id, assignedPlans.athleteId))
        .where(
          and(
            eq(assignedPlans.coachId, coachId),
            eq(assignedPlans.status, 'active'),
            isNull(assignedPlans.deletedAt),
            inArray(assignedPlans.athleteId, activeAthleteIds(tx, coachId)),
            sql`${endDate} between ${today} and ${today} + 14`,
          ),
        )
        .orderBy(asc(endDate), asc(users.displayName))
        .limit(limit);
    },

    inactiveAthletes(tx: Db, coachId: string, now: Date, days = 7, limit = 10) {
      const lastSessionAt = sql`max(${sessions.endedAt})`;
      const activePlan = tx
        .select({ id: assignedPlans.id })
        .from(assignedPlans)
        .where(
          and(
            eq(assignedPlans.athleteId, coachAthleteRelations.athleteId),
            eq(assignedPlans.coachId, coachId),
            eq(assignedPlans.status, 'active'),
            isNull(assignedPlans.deletedAt),
          ),
        );

      return tx
        .select({
          athleteId: users.id,
          athleteName: users.displayName,
          lastSessionAt: sql<Date | null>`${lastSessionAt}`.mapWith(sessions.endedAt),
        })
        .from(coachAthleteRelations)
        .innerJoin(users, eq(users.id, coachAthleteRelations.athleteId))
        .leftJoin(
          sessions,
          and(eq(sessions.athleteId, coachAthleteRelations.athleteId), isNull(sessions.deletedAt)),
        )
        .where(
          and(
            eq(coachAthleteRelations.coachId, coachId),
            eq(coachAthleteRelations.status, 'active'),
            exists(activePlan),
          ),
        )
        .groupBy(users.id, users.displayName)
        .having(
          or(
            isNull(lastSessionAt),
            lt(lastSessionAt, sql`${instant(now)} - ${days}::int * interval '1 day'`),
          ),
        )
        .orderBy(sql`${lastSessionAt} asc nulls first`, asc(users.displayName))
        .limit(limit);
    },

    stalledLoads(tx: Db, coachId: string, now: Date) {
      const inRecentWindow = sql`${sessions.endedAt} >= ${instant(now)} - interval '21 days'`;
      const recentTop = sql<number>`max(${setLogs.weight}) filter (where ${inRecentWindow})`;
      const earlierTop = sql`max(${setLogs.weight}) filter (where not ${inRecentWindow})`;
      const recentSessions = sql`count(distinct ${sessions.id}) filter (where ${inRecentWindow})`;

      return tx
        .select({
          athleteId: sessions.athleteId,
          athleteName: users.displayName,
          exerciseId: exercises.id,
          exerciseName: exercises.name,
          topWeight: recentTop.mapWith(Number),
        })
        .from(setLogs)
        .innerJoin(sessions, eq(sessions.id, setLogs.sessionId))
        .innerJoin(exercises, eq(exercises.id, setLogs.exerciseId))
        .innerJoin(users, eq(users.id, sessions.athleteId))
        .where(
          and(
            inArray(sessions.athleteId, activeAthleteIds(tx, coachId)),
            isNull(sessions.deletedAt),
            isNull(setLogs.deletedAt),
            gte(sessions.endedAt, sql`${instant(now)} - interval '42 days'`),
          ),
        )
        .groupBy(sessions.athleteId, users.displayName, exercises.id, exercises.name)
        .having(sql`${recentSessions} >= 3 and ${recentTop} > 0 and ${recentTop} <= ${earlierTop}`)
        .orderBy(asc(users.displayName), sql`${recentTop} desc`, asc(exercises.name));
    },

    athletePhones(tx: Db, coachId: string) {
      return tx
        .select({ athleteId: coachAthleteRelations.athleteId, phone: coachAthleteRelations.phone })
        .from(coachAthleteRelations)
        .where(and(eq(coachAthleteRelations.coachId, coachId), isNotNull(coachAthleteRelations.phone)));
    },

    lastSessionByAthlete(tx: Db, coachId: string) {
      return tx
        .select({
          athleteId: sessions.athleteId,
          lastSessionAt: sql<Date>`max(${sessions.endedAt})`.mapWith(sessions.endedAt),
        })
        .from(sessions)
        .where(
          and(
            inArray(sessions.athleteId, activeAthleteIds(tx, coachId)),
            isNull(sessions.deletedAt),
            isNotNull(sessions.endedAt),
          ),
        )
        .groupBy(sessions.athleteId);
    },

    async update(tx: Db, coachId: string, patch: CoachProfilePatch) {
      const { displayName, ...profilePatch } = patch;

      if (displayName !== undefined) {
        await tx.update(users).set({ displayName, updatedAt: new Date() }).where(eq(users.id, coachId));
      }

      if (Object.keys(profilePatch).length === 0) return;

      const touchesPayment =
        'pixKey' in profilePatch || 'pixKeyType' in profilePatch || 'monthlyPriceCents' in profilePatch;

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
