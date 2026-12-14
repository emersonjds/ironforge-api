import { randomUUID } from 'node:crypto';
import type { Database } from '../../shared/db/client.js';
import type { PlanDay } from '../../shared/domain/plan.js';
import { BadRequestError, NotFoundError } from '../../shared/http/errors.js';
import { withTenant } from '../../shared/tenancy/with-tenant.js';
import type { PlanTemplateService } from '../plan-templates/service.js';
import type { AssignedPlanRecord, AssignmentsRepository, NewAssignedPlanInput } from './repository.js';
import type {
  AssignPlanBody,
  BulkAssignPlanBody,
  ListAssignmentsQuery,
  UpdateAssignmentBody,
} from './schema.js';

export const MAX_BULK_ATHLETES = 200;
const MS_PER_DAY = 86_400_000;

function currentWeekNumber(startDate: string, now: Date = new Date()): number {
  const start = new Date(`${startDate}T00:00:00Z`);
  const elapsedDays = Math.floor((now.getTime() - start.getTime()) / MS_PER_DAY);

  return Math.max(1, Math.floor(elapsedDays / 7) + 1);
}

/**
 * `weekVisibility` is a coach-facing gate on future-week progression notes, not a filter on
 * `days` — the assignment stores a single repeating weekly template shared by every week, so
 * there is nothing week-specific in `days` to hold back.
 */
function applyWeekVisibility<T extends AssignedPlanRecord>(assignment: T): T {
  if (assignment.weekVisibility === 'all') {
    return assignment;
  }

  const current = Math.min(currentWeekNumber(assignment.startDate), assignment.weeks);
  const lastVisibleWeek = assignment.weekVisibility === 'current_only' ? current : current + 1;

  return {
    ...assignment,
    weekConfigs: assignment.weekConfigs.filter(
      (config) => config.weekNumber >= current && config.weekNumber <= lastVisibleWeek,
    ),
  };
}

export function createAssignmentsService(deps: {
  db: Database;
  repository: AssignmentsRepository;
  planTemplates: PlanTemplateService;
}) {
  const { db, repository, planTemplates } = deps;

  function snapshotDays(days: PlanDay[]): PlanDay[] {
    return days.map((day) => ({
      ...day,
      id: randomUUID(),
      exercises: day.exercises.map((exercise) => ({ ...exercise, id: randomUUID() })),
    }));
  }

  return {
    async assign(coachId: string, templateId: string, body: AssignPlanBody) {
      const template = await planTemplates.getById(coachId, templateId);

      return withTenant(db, coachId, async (tx) => {
        const activeAthletes = await repository.findActiveAthleteIds(tx, coachId, [
          body.athleteId,
        ]);

        if (!activeAthletes.has(body.athleteId)) {
          throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found for this coach.');
        }

        const [created] = await repository.insertMany(tx, [
          {
            athleteId: body.athleteId,
            coachId,
            templateId: template.id,
            name: template.name,
            weeks: template.weeks,
            startDate: body.startDate,
            days: snapshotDays(template.days),
            weekConfigs: body.weekConfigs ?? [],
            coachNotes: body.coachNotes ?? null,
          },
        ]);

        return created!;
      });
    },

    async bulkAssign(coachId: string, templateId: string, body: BulkAssignPlanBody) {
      if (body.athleteIds.length > MAX_BULK_ATHLETES) {
        throw new BadRequestError(
          'TOO_MANY_ATHLETES',
          `Cannot assign to more than ${MAX_BULK_ATHLETES} athletes in a single call.`,
        );
      }

      const template = await planTemplates.getById(coachId, templateId);
      const uniqueAthleteIds = [...new Set(body.athleteIds)];

      return withTenant(db, coachId, async (tx) => {
        const activeAthletes = await repository.findActiveAthleteIds(
          tx,
          coachId,
          uniqueAthleteIds,
        );
        const invalidAthleteIds = uniqueAthleteIds.filter((id) => !activeAthletes.has(id));

        if (invalidAthleteIds.length > 0) {
          throw new BadRequestError(
            'INVALID_ATHLETES',
            'Some athletes are not active athletes of this coach.',
            { athleteIds: invalidAthleteIds },
          );
        }

        const inputs: NewAssignedPlanInput[] = uniqueAthleteIds.map((athleteId) => ({
          athleteId,
          coachId,
          templateId: template.id,
          name: template.name,
          weeks: template.weeks,
          startDate: body.startDate,
          days: snapshotDays(template.days),
          weekConfigs: body.weekConfigs ?? [],
          coachNotes: body.coachNotes ?? null,
        }));

        return repository.insertMany(tx, inputs);
      });
    },

    async listForCoach(coachId: string, query: ListAssignmentsQuery) {
      return withTenant(db, coachId, async (tx) => {
        const { items, total } = await repository.findManyForCoach(tx, coachId, query);

        return { items, total, limit: query.limit, offset: query.offset };
      });
    },

    async listForAthlete(athleteId: string, query: ListAssignmentsQuery) {
      const { items, total } = await repository.findManyForAthlete(db, athleteId, query);

      return { items: items.map(applyWeekVisibility), total, limit: query.limit, offset: query.offset };
    },

    async getByIdForCoach(coachId: string, id: string) {
      return withTenant(db, coachId, async (tx) => {
        const row = await repository.findByIdForCoach(tx, coachId, id);

        if (!row) {
          throw new NotFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
        }

        return row;
      });
    },

    async getByIdForAthlete(athleteId: string, id: string) {
      const row = await repository.findByIdForAthlete(db, athleteId, id);

      if (!row) {
        throw new NotFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
      }

      return applyWeekVisibility(row);
    },

    async update(coachId: string, id: string, body: UpdateAssignmentBody) {
      if (body.days !== undefined) {
        throw new BadRequestError(
          'SNAPSHOT_IMMUTABLE',
          'The assigned plan snapshot cannot be modified.',
        );
      }

      return withTenant(db, coachId, async (tx) => {
        const existing = await repository.findByIdForCoach(tx, coachId, id);

        if (!existing) {
          throw new NotFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
        }

        return repository.update(tx, id, {
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.coachNotes !== undefined ? { coachNotes: body.coachNotes } : {}),
          ...(body.weekVisibility !== undefined ? { weekVisibility: body.weekVisibility } : {}),
          ...(body.weekConfigs !== undefined ? { weekConfigs: body.weekConfigs } : {}),
          version: existing.version + 1,
        });
      });
    },

    async remove(coachId: string, id: string) {
      return withTenant(db, coachId, async (tx) => {
        const existing = await repository.findByIdForCoach(tx, coachId, id);

        if (!existing) {
          throw new NotFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
        }

        await repository.softDelete(tx, id);
      });
    },
  };
}

export type AssignmentsService = ReturnType<typeof createAssignmentsService>;
