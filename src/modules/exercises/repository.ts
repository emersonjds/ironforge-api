import { and, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { exercises } from '../../shared/db/schema/index.js';
import type { CreateExerciseBody, ListExercisesQuery, UpdateExerciseBody } from './schema.js';

export type ExerciseRecord = typeof exercises.$inferSelect;

export function createExercisesRepository(db: Database) {
  return {
    async list(coachId: string | null, query: ListExercisesQuery) {
      const conditions = [
        isNull(exercises.deletedAt),
        coachId
          ? or(isNull(exercises.ownerCoachId), eq(exercises.ownerCoachId, coachId))
          : isNull(exercises.ownerCoachId),
      ];

      if (query.primaryMuscle) {
        conditions.push(eq(exercises.primaryMuscle, query.primaryMuscle));
      }

      if (query.equipment) {
        conditions.push(eq(exercises.equipment, query.equipment));
      }

      if (query.movementPattern) {
        conditions.push(eq(exercises.movementPattern, query.movementPattern));
      }

      if (query.difficultyLevel) {
        conditions.push(eq(exercises.difficultyLevel, query.difficultyLevel));
      }

      if (query.baseExerciseId) {
        conditions.push(eq(exercises.baseExerciseId, query.baseExerciseId));
      }

      if (query.search) {
        conditions.push(ilike(exercises.name, `%${query.search}%`));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        db
          .select()
          .from(exercises)
          .where(where)
          .orderBy(exercises.name)
          .limit(query.limit)
          .offset(query.offset),
        db.select({ total: sql<number>`count(*)::int` }).from(exercises).where(where),
      ]);

      return { items, total: totalRows[0]?.total ?? 0 };
    },

    async findVisibleById(coachId: string | null, id: string) {
      const [row] = await db
        .select()
        .from(exercises)
        .where(
          and(
            eq(exercises.id, id),
            isNull(exercises.deletedAt),
            coachId ? or(isNull(exercises.ownerCoachId), eq(exercises.ownerCoachId, coachId)) : isNull(exercises.ownerCoachId),
          ),
        )
        .limit(1);

      return row;
    },

    async findActiveById(id: string) {
      const [row] = await db
        .select()
        .from(exercises)
        .where(and(eq(exercises.id, id), isNull(exercises.deletedAt)))
        .limit(1);

      return row;
    },

    async create(coachId: string, body: CreateExerciseBody) {
      const [row] = await db
        .insert(exercises)
        .values({ ...body, ownerCoachId: coachId })
        .returning();

      return row!;
    },

    async update(id: string, body: UpdateExerciseBody) {
      const [row] = await db
        .update(exercises)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(exercises.id, id))
        .returning();

      return row!;
    },

    async softDelete(id: string) {
      await db.update(exercises).set({ deletedAt: new Date() }).where(eq(exercises.id, id));
    },
  };
}

export type ExercisesRepository = ReturnType<typeof createExercisesRepository>;
