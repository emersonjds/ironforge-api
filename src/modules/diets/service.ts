import type { Database } from '../../shared/db/client.js';
import { NotFoundError } from '../../shared/http/errors.js';
import { withTenant } from '../../shared/tenancy/with-tenant.js';
import type { DietsRepository } from './repository.js';
import type {
  CreateDietTemplateBody,
  ListDietTemplatesQuery,
  UpdateDietTemplateBody,
} from './schema.js';

export function createDietsService(deps: { db: Database; repository: DietsRepository }) {
  const { db, repository } = deps;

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
  };
}

export type DietsService = ReturnType<typeof createDietsService>;
