import { randomUUID } from 'node:crypto';
import type { Database } from '../../shared/db/client.js';
import type { PlanDay } from '../../shared/domain/plan.js';
import { BadRequestError, NotFoundError } from '../../shared/http/errors.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import { withTenant } from '../../shared/tenancy/with-tenant.js';
import type { PlanTemplatesRepository } from './repository.js';
import type {
  CreatePlanTemplateBody,
  ListPlanTemplatesQuery,
  PlanDayInput,
  UpdatePlanTemplateBody,
} from './schema.js';

export function createPlanTemplateService(deps: {
  db: Database;
  repository: PlanTemplatesRepository;
}) {
  const { db, repository } = deps;

  async function assertExercisesVisible(tx: Transaction, coachId: string, days: PlanDay[]) {
    const exerciseIds = [
      ...new Set(days.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseId))),
    ];

    if (exerciseIds.length === 0) {
      return;
    }

    const visible = await repository.findVisibleExerciseIds(tx, coachId, exerciseIds);
    const unknown = exerciseIds.filter((id) => !visible.has(id));

    if (unknown.length > 0) {
      throw new BadRequestError(
        'UNKNOWN_EXERCISE',
        'One or more exercises do not exist or are not visible to this coach.',
        { exerciseIds: unknown },
      );
    }
  }

  return {
    async list(coachId: string, query: ListPlanTemplatesQuery) {
      return withTenant(db, coachId, async (tx) => {
        const { items, total } = await repository.findMany(tx, coachId, query);

        return { items, total, limit: query.limit, offset: query.offset };
      });
    },

    async getById(coachId: string, id: string) {
      return withTenant(db, coachId, async (tx) => {
        const row = await repository.findById(tx, coachId, id);

        if (!row) {
          throw new NotFoundError('PLAN_TEMPLATE_NOT_FOUND', 'Plan template not found.');
        }

        return row;
      });
    },

    async create(coachId: string, body: CreatePlanTemplateBody) {
      return withTenant(db, coachId, async (tx) => {
        const days = hydrateDays(body.days);
        await assertExercisesVisible(tx, coachId, days);

        return repository.create(tx, coachId, { ...body, days });
      });
    },

    async update(coachId: string, id: string, body: UpdatePlanTemplateBody) {
      return withTenant(db, coachId, async (tx) => {
        const existing = await repository.findById(tx, coachId, id);

        if (!existing) {
          throw new NotFoundError('PLAN_TEMPLATE_NOT_FOUND', 'Plan template not found.');
        }

        const days = body.days ? hydrateDays(body.days) : undefined;

        if (days) {
          await assertExercisesVisible(tx, coachId, days);
        }

        return repository.update(tx, id, {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.weeks !== undefined ? { weeks: body.weeks } : {}),
          ...(body.targetLevel !== undefined ? { targetLevel: body.targetLevel } : {}),
          ...(body.targetGoal !== undefined ? { targetGoal: body.targetGoal } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(days ? { days } : {}),
          version: existing.version + 1,
        });
      });
    },

    async remove(coachId: string, id: string) {
      return withTenant(db, coachId, async (tx) => {
        const existing = await repository.findById(tx, coachId, id);

        if (!existing) {
          throw new NotFoundError('PLAN_TEMPLATE_NOT_FOUND', 'Plan template not found.');
        }

        await repository.softDelete(tx, id);
      });
    },
  };
}

function hydrateDays(days: PlanDayInput[]): PlanDay[] {
  return days.map((day) => ({
    ...day,
    id: randomUUID(),
    exercises: day.exercises.map((exercise) => ({ ...exercise, id: randomUUID() })),
  }));
}

export type PlanTemplateService = ReturnType<typeof createPlanTemplateService>;
