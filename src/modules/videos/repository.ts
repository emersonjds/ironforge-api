import { and, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { isInPlanAssignedTo } from '../../shared/db/assigned-exercises.js';
import type { Database } from '../../shared/db/client.js';
import { exerciseDemos, exercises, users, videos } from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { ListVideosQuery } from './schema.js';

type Db = Database | Transaction;

export type VideoRecord = typeof videos.$inferSelect;
export type DemoRecord = typeof exerciseDemos.$inferSelect;

function visibleToCoach(coachId: string | null) {
  return and(
    isNull(videos.deletedAt),
    coachId ? or(isNull(videos.coachId), eq(videos.coachId, coachId)) : isNull(videos.coachId),
  );
}

export function createVideosRepository() {
  return {
    async list(db: Db, coachId: string, query: ListVideosQuery) {
      const filters = [visibleToCoach(coachId)];

      if (query.status) filters.push(eq(videos.status, query.status));
      if (query.source) filters.push(eq(videos.source, query.source));
      if (query.owner)
        filters.push(query.owner === 'mine' ? eq(videos.coachId, coachId) : isNull(videos.coachId));
      if (query.performerGender) filters.push(eq(videos.performerGender, query.performerGender));
      if (query.search) filters.push(ilike(videos.title, `%${query.search}%`));
      if (query.linkedToExerciseId) {
        filters.push(
          sql`exists (select 1 from ${exerciseDemos} d where d.video_id = ${videos.id} and d.exercise_id = ${query.linkedToExerciseId})`,
        );
      }

      const where = and(...filters);
      const [rows, [totals]] = await Promise.all([
        db
          .select()
          .from(videos)
          .where(where)
          .orderBy(desc(videos.createdAt))
          .limit(query.limit)
          .offset(query.offset),
        db.select({ value: count() }).from(videos).where(where),
      ]);

      return { items: rows, total: totals?.value ?? 0 };
    },

    async findVisible(db: Db, coachId: string | null, id: string) {
      const [row] = await db
        .select()
        .from(videos)
        .where(and(eq(videos.id, id), visibleToCoach(coachId)))
        .limit(1);

      return row;
    },

    async findOwned(db: Db, coachId: string, id: string) {
      const [row] = await db
        .select()
        .from(videos)
        .where(and(eq(videos.id, id), isNull(videos.deletedAt)))
        .limit(1);

      if (!row || (row.coachId !== null && row.coachId !== coachId)) {
        return { row: undefined, isPlatform: false };
      }

      return { row, isPlatform: row.coachId === null };
    },

    async insert(db: Db, values: typeof videos.$inferInsert) {
      const [row] = await db.insert(videos).values(values).returning();

      return row!;
    },

    async update(db: Db, coachId: string, id: string, values: Partial<typeof videos.$inferInsert>) {
      const [row] = await db
        .update(videos)
        .set({ ...values, updatedAt: new Date(), version: sql`${videos.version} + 1` })
        .where(and(eq(videos.id, id), eq(videos.coachId, coachId), isNull(videos.deletedAt)))
        .returning();

      return row;
    },

    async confirmUpload(db: Db, coachId: string, id: string, sizeBytes: number) {
      const [row] = await db
        .update(videos)
        .set({
          status: 'ready',
          errorReason: null,
          sizeBytes,
          updatedAt: new Date(),
          version: sql`${videos.version} + 1`,
        })
        .where(
          and(
            eq(videos.id, id),
            eq(videos.coachId, coachId),
            eq(videos.status, 'pending'),
            isNull(videos.deletedAt),
          ),
        )
        .returning();

      return row;
    },

    async softDelete(tx: Transaction, coachId: string, id: string) {
      await tx
        .delete(exerciseDemos)
        .where(and(eq(exerciseDemos.videoId, id), eq(exerciseDemos.coachId, coachId)));
      await tx
        .update(videos)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(videos.id, id), eq(videos.coachId, coachId)));
    },

    /**
     * Reads the active relation, not the denormalised column on the profile:
     * ending a relationship marks the relation terminated, and an athlete whose
     * coaching ended must stop seeing that coach's videos.
     */
    async findAthleteCoachId(db: Db, athleteId: string) {
      const [row] = await db.execute<{ coachId: string | null }>(
        sql`select athlete_active_coach_id(${athleteId}::uuid) as "coachId"`,
      );

      return row?.coachId ?? null;
    },

    async exerciseVisible(db: Db, coachId: string | null, exerciseId: string, athleteId?: string) {
      const inLibrary = and(
        isNull(exercises.deletedAt),
        coachId
          ? or(isNull(exercises.ownerCoachId), eq(exercises.ownerCoachId, coachId))
          : isNull(exercises.ownerCoachId),
      );
      const [row] = await db
        .select({ id: exercises.id })
        .from(exercises)
        .where(
          and(
            eq(exercises.id, exerciseId),
            athleteId ? or(inLibrary, isInPlanAssignedTo(athleteId, exercises.id)) : inLibrary,
          ),
        )
        .limit(1);

      return Boolean(row);
    },

    async linkDemo(
      tx: Transaction,
      input: {
        exerciseId: string;
        videoId: string;
        coachId: string;
        isPrimary: boolean;
        coachNote: string | null;
      },
    ) {
      if (input.isPrimary) {
        await tx
          .update(exerciseDemos)
          .set({ isPrimary: false })
          .where(
            and(eq(exerciseDemos.exerciseId, input.exerciseId), eq(exerciseDemos.coachId, input.coachId)),
          );
      }

      const [row] = await tx
        .insert(exerciseDemos)
        .values({
          exerciseId: input.exerciseId,
          videoId: input.videoId,
          coachId: input.coachId,
          isPrimary: input.isPrimary,
          coachNote: input.coachNote,
        })
        .onConflictDoUpdate({
          target: [exerciseDemos.exerciseId, exerciseDemos.videoId, exerciseDemos.coachId],
          set: { isPrimary: input.isPrimary, coachNote: input.coachNote },
        })
        .returning();

      return row!;
    },

    async findOwnDemo(db: Db, exerciseId: string, videoId: string, coachId: string) {
      const [row] = await db
        .select()
        .from(exerciseDemos)
        .where(
          and(
            eq(exerciseDemos.exerciseId, exerciseId),
            eq(exerciseDemos.videoId, videoId),
            eq(exerciseDemos.coachId, coachId),
          ),
        )
        .limit(1);

      return row;
    },

    async unlinkDemo(db: Db, exerciseId: string, videoId: string, coachId: string) {
      await db
        .delete(exerciseDemos)
        .where(
          and(
            eq(exerciseDemos.exerciseId, exerciseId),
            eq(exerciseDemos.videoId, videoId),
            eq(exerciseDemos.coachId, coachId),
          ),
        );
    },

    listDemos(
      db: Db,
      exerciseId: string,
      coachId: string | null,
      performerGender?: string,
      preferredGender?: string,
    ) {
      const filters = [
        eq(exerciseDemos.exerciseId, exerciseId),
        isNull(videos.deletedAt),
        eq(videos.status, 'ready'),
        coachId
          ? or(isNull(exerciseDemos.coachId), eq(exerciseDemos.coachId, coachId))
          : isNull(exerciseDemos.coachId),
      ];

      if (performerGender) {
        filters.push(
          or(eq(videos.performerGender, 'all'), sql`${videos.performerGender}::text = ${performerGender}`)!,
        );
      }

      return db
        .select({
          demo: exerciseDemos,
          video: videos,
          coach: { id: users.id, name: users.displayName, avatarUrl: users.avatarUrl },
        })
        .from(exerciseDemos)
        .innerJoin(videos, eq(videos.id, exerciseDemos.videoId))
        .leftJoin(users, eq(users.id, videos.coachId))
        .where(and(...filters))
        .orderBy(
          sql`case when ${preferredGender ?? null}::text is null or ${videos.performerGender}::text = ${preferredGender ?? null}::text then 0 when ${videos.performerGender}::text = 'all' then 1 else 2 end`,
          sql`case when ${exerciseDemos.coachId} is not null then 0 else 1 end`,
          sql`case when ${exerciseDemos.isPrimary} then 0 else 1 end`,
          desc(exerciseDemos.createdAt),
        );
    },
  };
}

export type VideosRepository = ReturnType<typeof createVideosRepository>;
