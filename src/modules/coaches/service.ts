import type { Database } from '../../shared/db/client.js';
import { ConflictError, NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { CoachRepository } from './repository.js';
import type { CoachDashboard, CoachRetention, RetentionReason, UpdateCoachBody } from './schema.js';

const RETENTION_LIMIT = 50;
const STALLED_LOADS_PER_ATHLETE = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

type RetentionItem = CoachRetention['items'][number];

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

    getRetention(coachId: string, inactiveDays: number, timeZone: string): Promise<CoachRetention> {
      const now = new Date();

      return withTenant(db, coachId, async (tx) => {
        const inactive = await repository.inactiveAthletes(tx, coachId, now, inactiveDays, RETENTION_LIMIT);
        const stalledLoads = await repository.stalledLoads(tx, coachId, now);
        const plansEnding = await repository.plansEnding(tx, coachId, now, timeZone, RETENTION_LIMIT);
        const lastSessions = await repository.lastSessionByAthlete(tx, coachId);
        const lastSessionAt = new Map(lastSessions.map((row) => [row.athleteId, row.lastSessionAt]));
        const phones = await repository.athletePhones(tx, coachId);
        const phoneByAthlete = new Map(phones.map((row) => [row.athleteId, row.phone]));
        const items = new Map<string, RetentionItem>();

        const addReason = (athleteId: string, athleteName: string, reason: RetentionReason) => {
          const item = items.get(athleteId) ?? {
            athleteId,
            athleteName,
            phone: phoneByAthlete.get(athleteId) ?? null,
            lastSessionAt: lastSessionAt.get(athleteId) ?? null,
            reasons: [],
          };
          item.reasons.push(reason);
          items.set(athleteId, item);
        };

        for (const athlete of inactive) {
          const days = athlete.lastSessionAt
            ? Math.floor((now.getTime() - athlete.lastSessionAt.getTime()) / DAY_MS)
            : null;
          addReason(athlete.athleteId, athlete.athleteName, { type: 'inactive', days });
        }

        for (const load of stalledLoads) {
          const flagged = items
            .get(load.athleteId)
            ?.reasons.filter((reason) => reason.type === 'load_stalled');
          if (flagged && flagged.length >= STALLED_LOADS_PER_ATHLETE) continue;
          const { athleteId, athleteName, exerciseId, exerciseName, topWeight } = load;
          addReason(athleteId, athleteName, { type: 'load_stalled', exerciseId, exerciseName, topWeight });
        }

        for (const plan of plansEnding) {
          addReason(plan.athleteId, plan.athleteName, { type: 'plan_ending', endDate: plan.endDate });
        }

        return { inactiveDays, items: [...items.values()].slice(0, RETENTION_LIMIT) };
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
