import { ForbiddenError, NotFoundError } from '../../shared/http/errors.js';
import type { ExercisesRepository } from './repository.js';
import type { CreateExerciseBody, ListExercisesQuery, UpdateExerciseBody } from './schema.js';

export function createExercisesService(deps: { repository: ExercisesRepository }) {
  const { repository } = deps;

  async function requireOwnedExercise(coachId: string, id: string) {
    const exercise = await repository.findActiveById(id);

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

  async function requireVisibleBase(coachId: string, baseExerciseId: string | null | undefined) {
    if (!baseExerciseId) return;

    if (!(await repository.findVisibleById(coachId, baseExerciseId))) {
      throw new NotFoundError('BASE_EXERCISE_NOT_FOUND', 'Base exercise not found.');
    }
  }

  return {
    async list(coachId: string | null, query: ListExercisesQuery) {
      const { items, total } = await repository.list(coachId, query);

      return { items, total, limit: query.limit, offset: query.offset };
    },

    async getById(coachId: string | null, id: string) {
      const exercise = await repository.findVisibleById(coachId, id);

      if (!exercise) {
        throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
      }

      return exercise;
    },

    async create(coachId: string, body: CreateExerciseBody) {
      await requireVisibleBase(coachId, body.baseExerciseId);

      return repository.create(coachId, body);
    },

    async update(coachId: string, id: string, body: UpdateExerciseBody) {
      await requireOwnedExercise(coachId, id);
      await requireVisibleBase(coachId, body.baseExerciseId);

      return repository.update(id, body);
    },

    async remove(coachId: string, id: string) {
      await requireOwnedExercise(coachId, id);
      await repository.softDelete(id);
    },
  };
}

export type ExercisesService = ReturnType<typeof createExercisesService>;
