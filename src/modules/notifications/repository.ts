import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { coachAthleteRelations, notifications, sessions, users } from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { ListNotificationsQuery } from './schema.js';

export type NotificationRecord = typeof notifications.$inferSelect;

type Queryable = Database | Transaction;

export function createNotificationsRepository() {
  return {
    async findActiveCoachForAthlete(exec: Queryable, athleteId: string) {
      const [row] = await exec
        .select({ coachId: coachAthleteRelations.coachId })
        .from(coachAthleteRelations)
        .where(
          and(
            eq(coachAthleteRelations.athleteId, athleteId),
            eq(coachAthleteRelations.status, 'active'),
          ),
        )
        .limit(1);

      return row?.coachId;
    },

    async insertSessionCompleted(
      exec: Queryable,
      params: { coachId: string; athleteId: string; sessionId: string },
    ) {
      await exec
        .insert(notifications)
        .values({
          coachId: params.coachId,
          athleteId: params.athleteId,
          sessionId: params.sessionId,
          type: 'session_completed',
        })
        .onConflictDoNothing({
          target: notifications.sessionId,
          where: sql`${notifications.type} = 'session_completed'`,
        });
    },

    async listForCoach(exec: Queryable, coachId: string, query: ListNotificationsQuery) {
      const conditions = [eq(notifications.coachId, coachId)];

      if (query.unreadOnly) {
        conditions.push(isNull(notifications.readAt));
      }

      const where = and(...conditions);

      const [items, totalRows, unreadRows] = await Promise.all([
        exec
          .select({
            id: notifications.id,
            type: notifications.type,
            athleteId: notifications.athleteId,
            athleteName: users.displayName,
            sessionId: notifications.sessionId,
            sessionEndedAt: sessions.endedAt,
            sessionNotes: sessions.notes,
            readAt: notifications.readAt,
            createdAt: notifications.createdAt,
          })
          .from(notifications)
          .innerJoin(users, eq(users.id, notifications.athleteId))
          .leftJoin(sessions, eq(sessions.id, notifications.sessionId))
          .where(where)
          .orderBy(desc(notifications.createdAt))
          .limit(query.limit)
          .offset(query.offset),
        exec.select({ total: sql<number>`count(*)::int` }).from(notifications).where(where),
        exec
          .select({ total: sql<number>`count(*)::int` })
          .from(notifications)
          .where(and(eq(notifications.coachId, coachId), isNull(notifications.readAt))),
      ]);

      return { items, total: totalRows[0]?.total ?? 0, unreadCount: unreadRows[0]?.total ?? 0 };
    },

    async findOwnedIds(exec: Queryable, coachId: string, ids: string[]) {
      const rows = await exec
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.coachId, coachId), inArray(notifications.id, ids)));

      return rows.map((row) => row.id);
    },

    async markRead(exec: Queryable, coachId: string, ids: string[]) {
      const rows = await exec
        .update(notifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(notifications.coachId, coachId),
            inArray(notifications.id, ids),
            isNull(notifications.readAt),
          ),
        )
        .returning({ id: notifications.id });

      return rows.length;
    },

    async markAllRead(exec: Queryable, coachId: string) {
      const rows = await exec
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.coachId, coachId), isNull(notifications.readAt)))
        .returning({ id: notifications.id });

      return rows.length;
    },
  };
}

export type NotificationsRepository = ReturnType<typeof createNotificationsRepository>;
