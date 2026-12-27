import type { Database } from '../../shared/db/client.js';
import { ForbiddenError, NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { ExercisesRepository, ExerciseViewer } from './repository.js';
import type { CreateExerciseBody, ListExercisesQuery, UpdateExerciseBody } from './schema.js';

export function createExercisesService(deps: { db: Database; repository: ExercisesRepository }) {
  const { db, repository } = deps;

  const withViewer = <T>({ coachId }: ExerciseViewer, run: (tx: Database | Transaction) => Promise<T>) =>
    coachId ? withTenant(db, coachId, run) : run(db);

  async function requireOwnedExercise(tx: Transaction, coachId: string, id: string) {
    const exercise = await repository.findActiveById(tx, id);

    if (!exercise) {
      throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
    }

    if (exercise.ownerCoachId === null) {
      throw new ForbiddenError('GLOBAL_EXERCISE_IMMUTABLE', 'Global exercises cannot be modified.');
    }

    if (exercise.ownerCoachId !== coachId) {
      throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
    }

    return exercise;
  }

  async function requireVisibleBase(
    tx: Transaction,
    coachId: string,
    baseExerciseId: string | null | undefined,
  ) {
    if (!baseExerciseId) return;

    if (!(await repository.findVisibleById(tx, { coachId }, baseExerciseId))) {
      throw new NotFoundError('BASE_EXERCISE_NOT_FOUND', 'Base exercise not found.');
    }
  }

  return {
    async list(viewer: ExerciseViewer, query: ListExercisesQuery) {
      const { items, total } = await withViewer(viewer, (tx) => repository.list(tx, viewer, query));

      return { items, total, limit: query.limit, offset: query.offset };
    },

    async getById(viewer: ExerciseViewer, id: string) {
      const exercise = await withViewer(viewer, (tx) => repository.findVisibleById(tx, viewer, id));

      if (!exercise) {
        throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
      }

      return exercise;
    },

    async create(coachId: string, body: CreateExerciseBody) {
      return withTenant(db, coachId, async (tx) => {
        await requireVisibleBase(tx, coachId, body.baseExerciseId);

        return repository.create(tx, coachId, body);
      });
    },

    async update(coachId: string, id: string, body: UpdateExerciseBody) {
      const updated = await withTenant(db, coachId, async (tx) => {
        await requireOwnedExercise(tx, coachId, id);
        await requireVisibleBase(tx, coachId, body.baseExerciseId);

        return repository.update(tx, coachId, id, body);
      });

      if (!updated) {
        throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
      }

      return updated;
    },

    async remove(coachId: string, id: string) {
      await withTenant(db, coachId, async (tx) => {
        await requireOwnedExercise(tx, coachId, id);
        await repository.softDelete(tx, coachId, id);
      });
    },
  };
}

export type ExercisesService = ReturnType<typeof createExercisesService>;
