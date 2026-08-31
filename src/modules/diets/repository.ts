import { and, asc, count, eq, ilike, isNull } from 'drizzle-orm';
import { dietTemplates } from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { CreateDietTemplateBody, ListDietTemplatesQuery } from './schema.js';

export type DietTemplateRecord = typeof dietTemplates.$inferSelect;

export type DietTemplateUpdate = Partial<{
  name: string;
  content: string;
}> & { version: number };

export function createDietsRepository() {
  return {
    async findMany(tx: Transaction, coachId: string, filters: ListDietTemplatesQuery) {
      const conditions = [eq(dietTemplates.coachId, coachId), isNull(dietTemplates.deletedAt)];

      if (filters.search) {
        conditions.push(ilike(dietTemplates.name, `%${filters.search}%`));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(dietTemplates)
          .where(where)
          .orderBy(asc(dietTemplates.createdAt))
          .limit(filters.limit)
          .offset(filters.offset),
        tx.select({ value: count() }).from(dietTemplates).where(where),
      ]);

      return { items, total: totalRows[0]?.value ?? 0 };
    },

    async findById(tx: Transaction, coachId: string, id: string) {
      const [row] = await tx
        .select()
        .from(dietTemplates)
        .where(
          and(
            eq(dietTemplates.id, id),
            eq(dietTemplates.coachId, coachId),
            isNull(dietTemplates.deletedAt),
          ),
        )
        .limit(1);

      return row;
    },

    async create(tx: Transaction, coachId: string, input: CreateDietTemplateBody) {
      const [row] = await tx
        .insert(dietTemplates)
        .values({ coachId, name: input.name, content: input.content })
        .returning();

      return row!;
    },

    async update(tx: Transaction, id: string, patch: DietTemplateUpdate) {
      const [row] = await tx
        .update(dietTemplates)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(dietTemplates.id, id))
        .returning();

      return row!;
    },

    async softDelete(tx: Transaction, id: string) {
      await tx
        .update(dietTemplates)
        .set({ deletedAt: new Date() })
        .where(eq(dietTemplates.id, id));
    },
  };
}

export type DietsRepository = ReturnType<typeof createDietsRepository>;
