import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import { bodyMeasurements, coachAthleteRelations } from '../../shared/db/schema/index.js';
import type { Transaction } from '../../shared/tenancy/with-tenant.js';
import type { CreateMeasurementBody, UpdateMeasurementBody } from './schema.js';

export type MeasurementRecord = typeof bodyMeasurements.$inferSelect;

type Queryable = Database | Transaction;

export function createMeasurementsRepository(db: Database) {
  return {
    async findActiveRelation(exec: Queryable, coachId: string, athleteId: string) {
      const [row] = await exec
        .select({ id: coachAthleteRelations.id })
        .from(coachAthleteRelations)
        .where(
          and(
            eq(coachAthleteRelations.coachId, coachId),
            eq(coachAthleteRelations.athleteId, athleteId),
            eq(coachAthleteRelations.status, 'active'),
          ),
        )
        .limit(1);

      return Boolean(row);
    },

    async insertMeasurement(
      exec: Queryable,
      athleteId: string,
      recordedBy: string,
      body: CreateMeasurementBody,
    ) {
      const [row] = await exec
        .insert(bodyMeasurements)
        .values({ athleteId, recordedBy, ...body })
        .returning();

      return row!;
    },

    listForAthlete(athleteId: string) {
      return db
        .select()
        .from(bodyMeasurements)
        .where(and(eq(bodyMeasurements.athleteId, athleteId), isNull(bodyMeasurements.deletedAt)))
        .orderBy(desc(bodyMeasurements.measuredAt));
    },

    async findById(exec: Queryable, id: string) {
      const [row] = await exec
        .select()
        .from(bodyMeasurements)
        .where(and(eq(bodyMeasurements.id, id), isNull(bodyMeasurements.deletedAt)))
        .limit(1);

      return row;
    },

    async update(exec: Queryable, id: string, patch: UpdateMeasurementBody) {
      const [row] = await exec
        .update(bodyMeasurements)
        .set({ ...patch, version: sql`${bodyMeasurements.version} + 1`, updatedAt: new Date() })
        .where(eq(bodyMeasurements.id, id))
        .returning();

      return row!;
    },

    async softDelete(exec: Queryable, id: string) {
      await exec
        .update(bodyMeasurements)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(bodyMeasurements.id, id));
    },
  };
}

export type MeasurementsRepository = ReturnType<typeof createMeasurementsRepository>;
