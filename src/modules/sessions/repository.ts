import { and, desc, eq, getTableColumns, gte, isNull, lte, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import {
  assignedPlans,
  coachAthleteRelations,
  loadHistoryEntries,
  sessions,
  setLogs,
} from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type {
  ListSessionsQuery,
  LogSetBody,
  StartSessionBody,
  UpdateSessionBody,
  UpdateSetBody,
} from './schema.js';

export type SessionRecord = typeof sessions.$inferSelect;
export type SetLogRecord = typeof setLogs.$inferSelect;
export type LoadHistoryRecord = typeof loadHistoryEntries.$inferSelect;

type Queryable = Database | Transaction;

export function createSessionsRepository(db: Database) {
  return {
    async insertSession(athleteId: string, body: StartSessionBody) {
      const [row] = await db
        .insert(sessions)
        .values({
          athleteId,
          assignedPlanId: body.assignedPlanId ?? null,
          planDayId: body.planDayId ?? null,
          startedAt: body.startedAt,
          bodyweightKg: body.bodyweightKg ?? null,
        })
        .returning();

      return row!;
    },

    async findAssignedPlanForAthlete(assignedPlanId: string, athleteId: string) {
      const [row] = await db
        .select({ id: assignedPlans.id })
        .from(assignedPlans)
        .where(
          and(
            eq(assignedPlans.id, assignedPlanId),
            eq(assignedPlans.athleteId, athleteId),
            isNull(assignedPlans.deletedAt),
          ),
        )
        .limit(1);

      return row;
    },

    async findOwnSession(exec: Queryable, athleteId: string, id: string) {
      const [row] = await exec
        .select()
        .from(sessions)
        .where(and(eq(sessions.id, id), eq(sessions.athleteId, athleteId), isNull(sessions.deletedAt)))
        .limit(1);

      return row;
    },

    async updateSession(exec: Queryable, id: string, patch: UpdateSessionBody) {
      const [row] = await exec
        .update(sessions)
        .set({ ...patch, version: sql`${sessions.version} + 1`, updatedAt: new Date() })
        .where(eq(sessions.id, id))
        .returning();

      return row!;
    },

    async findSessionDetail(exec: Queryable, id: string) {
      const [session] = await exec
        .select()
        .from(sessions)
        .where(and(eq(sessions.id, id), isNull(sessions.deletedAt)))
        .limit(1);

      if (!session) {
        return undefined;
      }

      const sets = await exec
        .select()
        .from(setLogs)
        .where(and(eq(setLogs.sessionId, id), isNull(setLogs.deletedAt)))
        .orderBy(setLogs.setIndex);

      return { session, sets };
    },

    async listSessionsFor(exec: Queryable, athleteId: string, filters: ListSessionsQuery) {
      const conditions = [eq(sessions.athleteId, athleteId), isNull(sessions.deletedAt)];

      if (filters.from) {
        conditions.push(gte(sessions.startedAt, filters.from));
      }

      if (filters.to) {
        conditions.push(lte(sessions.startedAt, filters.to));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        exec
          .select({
            ...getTableColumns(sessions),
            setCount: exec.$count(
              setLogs,
              and(eq(setLogs.sessionId, sessions.id), isNull(setLogs.deletedAt)),
            ),
          })
          .from(sessions)
          .where(where)
          .orderBy(desc(sessions.startedAt))
          .limit(filters.limit)
          .offset(filters.offset),
        exec.select({ total: sql<number>`count(*)::int` }).from(sessions).where(where),
      ]);

      return { items, total: totalRows[0]?.total ?? 0 };
    },

    async findActiveRelation(exec: Queryable, coachId: string, athleteId: string) {
      const [row] = await exec
        .select({ id: coachAthleteRelations.id })
        .from(coachAthleteRelations)
        .where(
          and(
            eq(coachAthleteRelations.coachId, coachId),
            eq(coachAthleteRelations.athleteId, athleteId),
            eq(coachAthleteRelations.status, 'active'),
          ),
        )
        .limit(1);

      return Boolean(row);
    },

    createSetWithHistory(athleteId: string, sessionId: string, body: LogSetBody) {
      return db.transaction(async (tx) => {
        if (body.id) {
          const [existing] = await tx
            .select()
            .from(setLogs)
            .where(and(eq(setLogs.id, body.id), eq(setLogs.sessionId, sessionId)))
            .limit(1);

          if (existing) {
            return existing;
          }
        }

        const [setLog] = await tx
          .insert(setLogs)
          .values({
            ...(body.id ? { id: body.id } : {}),
            sessionId,
            exerciseId: body.exerciseId,
            planExerciseId: body.planExerciseId ?? null,
            assignedPlanId: body.assignedPlanId ?? null,
            setIndex: body.setIndex,
            type: body.type,
            weight: body.weight,
            reps: body.reps,
            rir: body.rir ?? null,
            restTakenSeconds: body.restTakenSeconds ?? null,
            completedAt: body.completedAt,
            notes: body.notes ?? null,
          })
          .returning();

        if (setLog!.type !== 'warmup') {
          await tx.insert(loadHistoryEntries).values({
            athleteId,
            exerciseId: setLog!.exerciseId,
            sessionId,
            setLogId: setLog!.id,
            weight: setLog!.weight,
            reps: setLog!.reps,
            rir: setLog!.rir,
            setType: setLog!.type,
            performedAt: setLog!.completedAt,
          });
        }

        return setLog!;
      });
    },

    async findSetOwnedByAthlete(athleteId: string, setId: string) {
      const [row] = await db
        .select({ set: setLogs })
        .from(setLogs)
        .innerJoin(sessions, eq(setLogs.sessionId, sessions.id))
        .where(and(eq(setLogs.id, setId), eq(sessions.athleteId, athleteId), isNull(setLogs.deletedAt)))
        .limit(1);

      return row?.set;
    },

    updateSetWithHistory(current: SetLogRecord, patch: UpdateSetBody) {
      return db.transaction(async (tx) => {
        // The pre-correction weight only survives on the first edit: a second
        // correction must not overwrite it with the already-corrected value.
        const weightChanged = patch.weight !== undefined && patch.weight !== current.weight;
        const originalWeight =
          weightChanged && current.originalWeight === null ? current.weight : current.originalWeight;

        const [updated] = await tx
          .update(setLogs)
          .set({
            ...patch,
            ...(weightChanged ? { originalWeight } : {}),
            editedAt: new Date(),
            version: sql`${setLogs.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(setLogs.id, current.id))
          .returning();

        await tx
          .update(loadHistoryEntries)
          .set({
            ...(patch.weight !== undefined ? { weight: patch.weight } : {}),
            ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
            ...(patch.rir !== undefined ? { rir: patch.rir } : {}),
            ...(patch.completedAt !== undefined ? { performedAt: patch.completedAt } : {}),
          })
          .where(eq(loadHistoryEntries.setLogId, current.id));

        return updated!;
      });
    },

    async softDeleteSetWithHistory(setId: string) {
      await db.transaction(async (tx) => {
        await tx.update(setLogs).set({ deletedAt: new Date() }).where(eq(setLogs.id, setId));
        await tx
          .update(loadHistoryEntries)
          .set({ invalidatedAt: new Date(), invalidationReason: 'manual_override' })
          .where(and(eq(loadHistoryEntries.setLogId, setId), isNull(loadHistoryEntries.invalidatedAt)));
      });
    },

    findLoadHistory(
      exec: Queryable,
      athleteId: string,
      exerciseId: string | undefined,
      limit: number,
      offset: number,
    ) {
      const conditions = [
        eq(loadHistoryEntries.athleteId, athleteId),
        isNull(loadHistoryEntries.invalidatedAt),
      ];

      if (exerciseId) {
        conditions.push(eq(loadHistoryEntries.exerciseId, exerciseId));
      }

      return exec
        .select()
        .from(loadHistoryEntries)
        .where(and(...conditions))
        .orderBy(desc(loadHistoryEntries.performedAt))
        .limit(limit)
        .offset(offset);
    },

    findWeeklySummary(exec: Queryable, athleteId: string, weeks: number) {
      const weekStart = sql<string>`date_trunc('week', ${loadHistoryEntries.performedAt})`;

      return exec
        .select({
          weekStart: weekStart.mapWith((value: string) => new Date(value)).as('week_start'),
          totalVolume: sql<number>`sum(${loadHistoryEntries.weight} * ${loadHistoryEntries.reps})`.mapWith(
            Number,
          ),
          maxWeight: sql<number>`max(${loadHistoryEntries.weight})`.mapWith(Number),
        })
        .from(loadHistoryEntries)
        .where(and(eq(loadHistoryEntries.athleteId, athleteId), isNull(loadHistoryEntries.invalidatedAt)))
        .groupBy(weekStart)
        .orderBy(desc(weekStart))
        .limit(weeks);
    },

    findPersonalRecords(exec: Queryable, athleteId: string, exerciseId?: string) {
      const conditions = [
        eq(loadHistoryEntries.athleteId, athleteId),
        isNull(loadHistoryEntries.invalidatedAt),
      ];

      if (exerciseId) {
        conditions.push(eq(loadHistoryEntries.exerciseId, exerciseId));
      }

      return exec
        .selectDistinctOn([loadHistoryEntries.exerciseId], {
          exerciseId: loadHistoryEntries.exerciseId,
          weight: loadHistoryEntries.weight,
          reps: loadHistoryEntries.reps,
          performedAt: loadHistoryEntries.performedAt,
        })
        .from(loadHistoryEntries)
        .where(and(...conditions))
        .orderBy(
          loadHistoryEntries.exerciseId,
          desc(loadHistoryEntries.weight),
          desc(loadHistoryEntries.reps),
        );
    },
  };
}

export type SessionsRepository = ReturnType<typeof createSessionsRepository>;
