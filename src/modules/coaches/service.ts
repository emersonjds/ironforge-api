import type { Database } from '../../shared/db/client.js';
import { ConflictError, NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { CoachRepository } from './repository.js';
import type { UpdateCoachBody } from './schema.js';

export function createCoachService(deps: { db: Database; repository: CoachRepository }) {
  const { db, repository } = deps;

  async function loadProfile(tx: Transaction, coachId: string) {
    const profile = await repository.findById(tx, coachId);

    if (!profile) {
      throw new NotFoundError('COACH_NOT_FOUND', 'Coach profile not found.');
    }

    const activeAthleteCount = await repository.countActiveAthletes(tx, coachId);

    return { ...profile, activeAthleteCount };
  }

  return {
    getMe(coachId: string) {
      return withTenant(db, coachId, (tx) => loadProfile(tx, coachId));
    },

    updateMe(coachId: string, patch: UpdateCoachBody) {
      return withTenant(db, coachId, async (tx) => {
        if (patch.slug && (await repository.isSlugTaken(tx, patch.slug, coachId))) {
          throw new ConflictError('SLUG_ALREADY_TAKEN', 'This public page slug is already taken.');
        }

        await repository.update(tx, coachId, patch);

        return loadProfile(tx, coachId);
      });
    },

    async getPublicBySlug(slug: string) {
      const profile = await repository.findBySlug(slug);

      if (!profile) {
        throw new NotFoundError('COACH_NOT_FOUND', 'Coach not found.');
      }

      return profile;
    },
  };
}

export type CoachService = ReturnType<typeof createCoachService>;
