import type { Database } from '../../shared/db/client.js';
import { BadRequestError, NotFoundError } from '../../shared/http/errors.js';
import { withTenant } from '../../shared/tenancy/with-tenant.js';
// Same bulk-assign ceiling the plan template flow already enforces; one cap for the platform.
import { MAX_BULK_ATHLETES } from '../assignments/service.js';
import type { DietTemplateRecord, DietsRepository, NewAssignedDietInput } from './repository.js';
import type {
  AssignDietBody,
  BulkAssignDietBody,
  CreateDietTemplateBody,
  ListDietTemplatesQuery,
  UpdateDietTemplateBody,
} from './schema.js';

export function createDietsService(deps: { db: Database; repository: DietsRepository }) {
  const { db, repository } = deps;

  function toAssignedDietInput(
    coachId: string,
    athleteId: string,
    template: DietTemplateRecord,
  ): NewAssignedDietInput {
    return { athleteId, coachId, templateId: template.id, name: template.name, content: template.content };
  }

  return {
    async list(coachId: string, query: ListDietTemplatesQuery) {
      return withTenant(db, coachId, async (tx) => {
        const { items, total } = await repository.findMany(tx, coachId, query);

        return { items, total, limit: query.limit, offset: query.offset };
      });
    },

    async getById(coachId: string, id: string) {
      return withTenant(db, coachId, async (tx) => {
        const row = await repository.findById(tx, coachId, id);

        if (!row) {
          throw new NotFoundError('DIET_TEMPLATE_NOT_FOUND', 'Diet template not found.');
        }

        return row;
      });
    },

    async create(coachId: string, body: CreateDietTemplateBody) {
      return withTenant(db, coachId, (tx) => repository.create(tx, coachId, body));
    },

    async update(coachId: string, id: string, body: UpdateDietTemplateBody) {
      return withTenant(db, coachId, async (tx) => {
        const existing = await repository.findById(tx, coachId, id);

        if (!existing) {
          throw new NotFoundError('DIET_TEMPLATE_NOT_FOUND', 'Diet template not found.');
        }

        return repository.update(tx, id, {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.content !== undefined ? { content: body.content } : {}),
          version: existing.version + 1,
        });
      });
    },

    async remove(coachId: string, id: string) {
      return withTenant(db, coachId, async (tx) => {
        const existing = await repository.findById(tx, coachId, id);

        if (!existing) {
          throw new NotFoundError('DIET_TEMPLATE_NOT_FOUND', 'Diet template not found.');
        }

        await repository.softDelete(tx, id);
      });
    },

    async assign(coachId: string, templateId: string, body: AssignDietBody) {
      return withTenant(db, coachId, async (tx) => {
        const template = await repository.findById(tx, coachId, templateId);

        if (!template) {
          throw new NotFoundError('DIET_TEMPLATE_NOT_FOUND', 'Diet template not found.');
        }

        const activeAthletes = await repository.findActiveAthleteIds(tx, coachId, [body.athleteId]);

        if (!activeAthletes.has(body.athleteId)) {
          throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found for this coach.');
        }

        const [created] = await repository.insertMany(tx, [
          toAssignedDietInput(coachId, body.athleteId, template),
        ]);

        return created!;
      });
    },

    async bulkAssign(coachId: string, templateId: string, body: BulkAssignDietBody) {
      if (body.athleteIds.length > MAX_BULK_ATHLETES) {
        throw new BadRequestError(
          'TOO_MANY_ATHLETES',
          `Cannot assign to more than ${MAX_BULK_ATHLETES} athletes in a single call.`,
        );
      }

      const uniqueAthleteIds = [...new Set(body.athleteIds)];

      return withTenant(db, coachId, async (tx) => {
        const template = await repository.findById(tx, coachId, templateId);

        if (!template) {
          throw new NotFoundError('DIET_TEMPLATE_NOT_FOUND', 'Diet template not found.');
        }

        const activeAthletes = await repository.findActiveAthleteIds(tx, coachId, uniqueAthleteIds);
        const invalidAthleteIds = uniqueAthleteIds.filter((id) => !activeAthletes.has(id));

        if (invalidAthleteIds.length > 0) {
          throw new BadRequestError(
            'INVALID_ATHLETES',
            'Some athletes are not active athletes of this coach.',
            { athleteIds: invalidAthleteIds },
          );
        }

        const inputs = uniqueAthleteIds.map((athleteId) =>
          toAssignedDietInput(coachId, athleteId, template),
        );

        return repository.insertMany(tx, inputs);
      });
    },
  };
}

export type DietsService = ReturnType<typeof createDietsService>;
