import { and, asc, count, desc, eq, ilike, inArray, isNull } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { assignedDiets, coachAthleteRelations, dietTemplates } from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { CreateDietTemplateBody, ListDietTemplatesQuery } from './schema.js';

type Queryable = Database | Transaction;

export type DietTemplateRecord = typeof dietTemplates.$inferSelect;
export type AssignedDietRecord = typeof assignedDiets.$inferSelect;

export type DietTemplateUpdate = Partial<{
  name: string;
  content: string;
}> & { version: number };

export type NewAssignedDietInput = {
  athleteId: string;
  coachId: string;
  templateId: string;
  name: string;
  content: string;
};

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

    async findActiveAthleteIds(tx: Transaction, coachId: string, athleteIds: string[]) {
      if (athleteIds.length === 0) {
        return new Set<string>();
      }

      const rows = await tx
        .select({ athleteId: coachAthleteRelations.athleteId })
        .from(coachAthleteRelations)
        .where(
          and(
            eq(coachAthleteRelations.coachId, coachId),
            eq(coachAthleteRelations.status, 'active'),
            inArray(coachAthleteRelations.athleteId, athleteIds),
          ),
        );

      return new Set(rows.map((row) => row.athleteId));
    },

    async insertMany(tx: Transaction, inputs: NewAssignedDietInput[]) {
      if (inputs.length === 0) {
        return [];
      }

      return tx.insert(assignedDiets).values(inputs).returning();
    },

    async findCurrentForCoach(tx: Transaction, coachId: string, athleteId: string) {
      const [row] = await tx
        .select()
        .from(assignedDiets)
        .where(
          and(
            eq(assignedDiets.coachId, coachId),
            eq(assignedDiets.athleteId, athleteId),
            isNull(assignedDiets.deletedAt),
          ),
        )
        .orderBy(desc(assignedDiets.createdAt))
        .limit(1);

      return row;
    },

    async findCurrentForAthlete(db: Queryable, athleteId: string) {
      const [row] = await db
        .select()
        .from(assignedDiets)
        .where(and(eq(assignedDiets.athleteId, athleteId), isNull(assignedDiets.deletedAt)))
        .orderBy(desc(assignedDiets.createdAt))
        .limit(1);

      return row;
    },
  };
}

export type DietsRepository = ReturnType<typeof createDietsRepository>;
