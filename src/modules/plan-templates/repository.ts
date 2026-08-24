import { and, asc, count, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import { exercises, planTemplates } from '../../shared/db/schema/index.js';
import type { PlanDay } from '../../shared/domain/plan.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { CreatePlanTemplateBody, ListPlanTemplatesQuery } from './schema.js';

export type PlanTemplateRecord = typeof planTemplates.$inferSelect;

export type PlanTemplateUpdate = Partial<{
  name: string;
  weeks: number;
  targetLevel: PlanTemplateRecord['targetLevel'];
  targetGoal: PlanTemplateRecord['targetGoal'];
  description: string | null;
  days: PlanDay[];
}> & { version: number };

export function createPlanTemplatesRepository() {
  return {
    async findMany(tx: Transaction, coachId: string, filters: ListPlanTemplatesQuery) {
      const conditions = [eq(planTemplates.coachId, coachId), isNull(planTemplates.deletedAt)];

      if (filters.targetLevel) {
        conditions.push(eq(planTemplates.targetLevel, filters.targetLevel));
      }

      if (filters.targetGoal) {
        conditions.push(eq(planTemplates.targetGoal, filters.targetGoal));
      }

      if (filters.search) {
        conditions.push(ilike(planTemplates.name, `%${filters.search}%`));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(planTemplates)
          .where(where)
          .orderBy(asc(planTemplates.createdAt))
          .limit(filters.limit)
          .offset(filters.offset),
        tx.select({ value: count() }).from(planTemplates).where(where),
      ]);

      return { items, total: totalRows[0]?.value ?? 0 };
    },

    async findById(tx: Transaction, coachId: string, id: string) {
      const [row] = await tx
        .select()
        .from(planTemplates)
        .where(
          and(
            eq(planTemplates.id, id),
            eq(planTemplates.coachId, coachId),
            isNull(planTemplates.deletedAt),
          ),
        )
        .limit(1);

      return row;
    },

    async create(
      tx: Transaction,
      coachId: string,
      input: Omit<CreatePlanTemplateBody, 'days'> & { days: PlanDay[] },
    ) {
      const [row] = await tx
        .insert(planTemplates)
        .values({
          coachId,
          name: input.name,
          weeks: input.weeks,
          targetLevel: input.targetLevel,
          targetGoal: input.targetGoal,
          description: input.description ?? null,
          days: input.days,
        })
        .returning();

      return row!;
    },

    async update(tx: Transaction, id: string, patch: PlanTemplateUpdate) {
      const [row] = await tx
        .update(planTemplates)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(planTemplates.id, id))
        .returning();

      return row!;
    },

    async softDelete(tx: Transaction, id: string) {
      await tx
        .update(planTemplates)
        .set({ deletedAt: new Date() })
        .where(eq(planTemplates.id, id));
    },

    async findVisibleExerciseIds(tx: Transaction, coachId: string, ids: string[]) {
      if (ids.length === 0) {
        return new Set<string>();
      }

      const rows = await tx
        .select({ id: exercises.id })
        .from(exercises)
        .where(
          and(
            inArray(exercises.id, ids),
            isNull(exercises.deletedAt),
            or(isNull(exercises.ownerCoachId), eq(exercises.ownerCoachId, coachId)),
          ),
        );

      return new Set(rows.map((row) => row.id));
    },
  };
}

export type PlanTemplatesRepository = ReturnType<typeof createPlanTemplatesRepository>;
