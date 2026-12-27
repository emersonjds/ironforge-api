import { and, eq, getTableColumns, ilike, isNull, or, sql } from 'drizzle-orm';
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core';
import { isInPlanAssignedTo } from '../../shared/db/assigned-exercises.js';
import type { Database } from '../../shared/db/client.js';
import { exercises } from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { CreateExerciseBody, ListExercisesQuery, UpdateExerciseBody } from './schema.js';
import { GLOBAL_EXERCISES } from './seed.js';

type Db = Database | Transaction;

export type ExerciseRecord = typeof exercises.$inferSelect;

export type ExerciseViewer = { coachId?: string; athleteId?: string };

function visibleTo(
  { coachId, athleteId }: ExerciseViewer,
  table: { id: AnyPgColumn; deletedAt: AnyPgColumn; ownerCoachId: AnyPgColumn },
) {
  const inLibrary = and(
    isNull(table.deletedAt),
    coachId ? or(isNull(table.ownerCoachId), eq(table.ownerCoachId, coachId)) : isNull(table.ownerCoachId),
  );

  return athleteId && !coachId ? or(inLibrary, isInPlanAssignedTo(athleteId, table.id)) : inLibrary;
}

export async function seedGlobalExercises(db: Database) {
  for (const { baseExerciseName: _baseExerciseName, ...exercise } of GLOBAL_EXERCISES) {
    const [existing] = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.name, exercise.name), isNull(exercises.ownerCoachId)))
      .limit(1);

    if (existing) {
      await db.update(exercises).set(exercise).where(eq(exercises.id, existing.id));
    } else {
      await db.insert(exercises).values(exercise);
    }
  }

  for (const { name, baseExerciseName } of GLOBAL_EXERCISES) {
    if (!baseExerciseName) continue;

    const [base] = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.name, baseExerciseName), isNull(exercises.ownerCoachId)))
      .limit(1);

    if (!base) continue;

    await db
      .update(exercises)
      .set({ baseExerciseId: base.id })
      .where(and(eq(exercises.name, name), isNull(exercises.ownerCoachId)));
  }
}

export function createExercisesRepository() {
  return {
    async list(db: Db, viewer: ExerciseViewer, query: ListExercisesQuery) {
      const { coachId } = viewer;
      const baseExercise = alias(exercises, 'base_exercise');
      const variation = alias(exercises, 'variation');
      const conditions = [visibleTo(viewer, exercises)];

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

      if (query.owner === 'mine') {
        conditions.push(coachId ? eq(exercises.ownerCoachId, coachId) : sql`false`);
      }

      if (query.owner === 'catalog') {
        conditions.push(isNull(exercises.ownerCoachId));
      }

      if (query.search) {
        conditions.push(ilike(exercises.name, `%${query.search}%`));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        db
          .select({
            ...getTableColumns(exercises),
            baseName: baseExercise.name,
            variationCount: sql<number>`(${db
              .select({ count: sql`count(*)::int` })
              .from(variation)
              .where(and(eq(variation.baseExerciseId, exercises.id), visibleTo(viewer, variation)))})`,
          })
          .from(exercises)
          .leftJoin(
            baseExercise,
            and(eq(baseExercise.id, exercises.baseExerciseId), visibleTo(viewer, baseExercise)),
          )
          .where(where)
          .orderBy(exercises.name)
          .limit(query.limit)
          .offset(query.offset),
        db.select({ total: sql<number>`count(*)::int` }).from(exercises).where(where),
      ]);

      return { items, total: totalRows[0]?.total ?? 0 };
    },

    async findVisibleById(db: Db, viewer: ExerciseViewer, id: string) {
      const [row] = await db
        .select()
        .from(exercises)
        .where(and(eq(exercises.id, id), visibleTo(viewer, exercises)))
        .limit(1);

      return row;
    },

    async findActiveById(db: Db, id: string) {
      const [row] = await db
        .select()
        .from(exercises)
        .where(and(eq(exercises.id, id), isNull(exercises.deletedAt)))
        .limit(1);

      return row;
    },

    async create(db: Db, coachId: string, body: CreateExerciseBody) {
      const [row] = await db
        .insert(exercises)
        .values({ ...body, ownerCoachId: coachId })
        .returning();

      return row!;
    },

    async update(db: Db, coachId: string, id: string, body: UpdateExerciseBody) {
      const [row] = await db
        .update(exercises)
        .set({ ...body, updatedAt: new Date() })
        .where(and(eq(exercises.id, id), eq(exercises.ownerCoachId, coachId), isNull(exercises.deletedAt)))
        .returning();

      return row;
    },

    async softDelete(db: Db, coachId: string, id: string) {
      await db
        .update(exercises)
        .set({ deletedAt: new Date() })
        .where(and(eq(exercises.id, id), eq(exercises.ownerCoachId, coachId)));
    },
  };
}

export type ExercisesRepository = ReturnType<typeof createExercisesRepository>;
