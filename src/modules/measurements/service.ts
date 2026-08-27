import type { Database } from '../../shared/db/client.js';
import { NotFoundError } from '../../shared/http/errors.js';
import { withTenant, type Transaction } from '../../shared/tenancy/with-tenant.js';
import type { MeasurementsRepository } from './repository.js';
import type { CreateMeasurementBody, UpdateMeasurementBody } from './schema.js';

export function createMeasurementsService(deps: { repository: MeasurementsRepository; db: Database }) {
  const { repository, db } = deps;

  function runAsCoach<T>(coachId: string, athleteId: string, fn: (tx: Transaction) => Promise<T>) {
    return withTenant(db, coachId, async (tx) => {
      const active = await repository.findActiveRelation(tx, coachId, athleteId);

      if (!active) {
        throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found.');
      }

      return fn(tx);
    });
  }

  async function requireOwnMeasurement(tx: Transaction, coachId: string, id: string) {
    const measurement = await repository.findById(tx, id);

    if (!measurement) {
      throw new NotFoundError('MEASUREMENT_NOT_FOUND', 'Measurement not found.');
    }

    const active = await repository.findActiveRelation(tx, coachId, measurement.athleteId);

    if (!active) {
      throw new NotFoundError('MEASUREMENT_NOT_FOUND', 'Measurement not found.');
    }

    return measurement;
  }

  return {
    create(coachId: string, athleteId: string, body: CreateMeasurementBody) {
      return runAsCoach(coachId, athleteId, (tx) =>
        repository.insertMeasurement(tx, athleteId, coachId, body),
      );
    },

    list(coachId: string, athleteId: string) {
      return runAsCoach(coachId, athleteId, () => repository.listForAthlete(athleteId));
    },

    listOwn(athleteId: string) {
      return repository.listForAthlete(athleteId);
    },

    update(coachId: string, id: string, patch: UpdateMeasurementBody) {
      return withTenant(db, coachId, async (tx) => {
        await requireOwnMeasurement(tx, coachId, id);

        return repository.update(tx, id, patch);
      });
    },

    async remove(coachId: string, id: string) {
      await withTenant(db, coachId, async (tx) => {
        await requireOwnMeasurement(tx, coachId, id);
        await repository.softDelete(tx, id);
      });
    },
  };
}

export type MeasurementsService = ReturnType<typeof createMeasurementsService>;
