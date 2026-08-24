import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { assignedPlans, coachAthleteRelations } from '../../shared/db/schema/index.js';
import type { PlanDay, WeekConfig } from '../../shared/domain/plan.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { ListAssignmentsQuery } from './schema.js';

type Queryable = Database | Transaction;

export type AssignedPlanRecord = typeof assignedPlans.$inferSelect;

export type NewAssignedPlanInput = {
  athleteId: string;
  coachId: string;
  templateId: string;
  name: string;
  weeks: number;
  startDate: string;
  days: PlanDay[];
  weekConfigs: WeekConfig[];
  coachNotes: string | null;
};

export type AssignedPlanUpdate = Partial<{
  status: AssignedPlanRecord['status'];
  coachNotes: string | null;
  weekVisibility: AssignedPlanRecord['weekVisibility'];
  weekConfigs: WeekConfig[];
}> & { version: number };

export function createAssignmentsRepository() {
  return {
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

    async insertMany(tx: Transaction, inputs: NewAssignedPlanInput[]) {
      if (inputs.length === 0) {
        return [];
      }

      return tx.insert(assignedPlans).values(inputs).returning();
    },

    async findManyForCoach(tx: Transaction, coachId: string, filters: ListAssignmentsQuery) {
      const conditions = [eq(assignedPlans.coachId, coachId), isNull(assignedPlans.deletedAt)];

      if (filters.athleteId) {
        conditions.push(eq(assignedPlans.athleteId, filters.athleteId));
      }

      if (filters.status) {
        conditions.push(eq(assignedPlans.status, filters.status));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        tx
          .select()
          .from(assignedPlans)
          .where(where)
          .orderBy(desc(assignedPlans.createdAt))
          .limit(filters.limit)
          .offset(filters.offset),
        tx.select({ value: count() }).from(assignedPlans).where(where),
      ]);

      return { items, total: totalRows[0]?.value ?? 0 };
    },

    async findManyForAthlete(db: Queryable, athleteId: string, filters: ListAssignmentsQuery) {
      const conditions = [eq(assignedPlans.athleteId, athleteId), isNull(assignedPlans.deletedAt)];

      if (filters.status) {
        conditions.push(eq(assignedPlans.status, filters.status));
      }

      const where = and(...conditions);

      const [items, totalRows] = await Promise.all([
        db
          .select()
          .from(assignedPlans)
          .where(where)
          .orderBy(desc(assignedPlans.createdAt))
          .limit(filters.limit)
          .offset(filters.offset),
        db.select({ value: count() }).from(assignedPlans).where(where),
      ]);

      return { items, total: totalRows[0]?.value ?? 0 };
    },

    async findByIdForCoach(tx: Transaction, coachId: string, id: string) {
      const [row] = await tx
        .select()
        .from(assignedPlans)
        .where(
          and(
            eq(assignedPlans.id, id),
            eq(assignedPlans.coachId, coachId),
            isNull(assignedPlans.deletedAt),
          ),
        )
        .limit(1);

      return row;
    },

    async findByIdForAthlete(db: Queryable, athleteId: string, id: string) {
      const [row] = await db
        .select()
        .from(assignedPlans)
        .where(
          and(
            eq(assignedPlans.id, id),
            eq(assignedPlans.athleteId, athleteId),
            isNull(assignedPlans.deletedAt),
          ),
        )
        .limit(1);

      return row;
    },

    async update(tx: Transaction, id: string, patch: AssignedPlanUpdate) {
      const [row] = await tx
        .update(assignedPlans)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(assignedPlans.id, id))
        .returning();

      return row!;
    },

    async softDelete(tx: Transaction, id: string) {
      await tx
        .update(assignedPlans)
        .set({ deletedAt: new Date() })
        .where(eq(assignedPlans.id, id));
    },
  };
}

export type AssignmentsRepository = ReturnType<typeof createAssignmentsRepository>;
