import type { Database } from '../../shared/db/client.js';
import { ConflictError, NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { CoachRepository } from './repository.js';
import type { CoachDashboard, UpdateCoachBody } from './schema.js';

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

    getDashboard(coachId: string, timeZone: string): Promise<CoachDashboard> {
      const now = new Date();

      return withTenant(db, coachId, async (tx) => {
        const activeAthletes = await repository.countActiveAthletes(tx, coachId);
        const totals = await repository.sessionTotals(tx, coachId, now, timeZone);
        const plansEnding = await repository.plansEnding(tx, coachId, now, timeZone);
        const inactiveAthletes = await repository.inactiveAthletes(tx, coachId, now);

        return {
          today: { sessionsCompleted: totals.sessionsToday, athletesTrained: totals.athletesToday },
          week: {
            activeAthletes,
            athletesTrained: totals.athletesThisWeek,
            adherenceRate: activeAthletes === 0 ? 0 : totals.athletesThisWeek / activeAthletes,
          },
          plansEnding,
          attention: { painFlags: [], inactiveAthletes },
        };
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
