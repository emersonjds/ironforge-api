import { randomBytes } from 'node:crypto';
import { hashToken } from '../../shared/auth/tokens.js';
import type { Database } from '../../shared/db/client.js';
import { ConflictError, NotFoundError } from '../../shared/http/errors.js';
import { withTenant, type Transaction } from '../../shared/tenancy/with-tenant.js';
import type { AthleteRepository } from './repository.js';
import type { AthleteListQuery, CreateInviteBody, UpdateAthleteBody } from './schema.js';

const INVITE_TTL_DAYS = 7;

export function createAthleteService(deps: { db: Database; repository: AthleteRepository }) {
  const { db, repository } = deps;

  async function requireAthlete(
    tx: Transaction,
    coachId: string,
    athleteId: string,
    status?: 'active',
  ) {
    const athlete = await repository.findForCoach(tx, coachId, athleteId, status);

    if (!athlete) {
      throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found.');
    }

    return athlete;
  }

  return {
    list(coachId: string, status?: AthleteListQuery['status']) {
      return withTenant(db, coachId, (tx) => repository.listForCoach(tx, coachId, status));
    },

    get(coachId: string, athleteId: string) {
      return withTenant(db, coachId, (tx) => requireAthlete(tx, coachId, athleteId));
    },

    update(coachId: string, athleteId: string, patch: UpdateAthleteBody) {
      return withTenant(db, coachId, async (tx) => {
        await requireAthlete(tx, coachId, athleteId, 'active');
        await repository.updateProfile(tx, athleteId, patch);

        return requireAthlete(tx, coachId, athleteId);
      });
    },

    remove(coachId: string, athleteId: string) {
      return withTenant(db, coachId, async (tx) => {
        await requireAthlete(tx, coachId, athleteId, 'active');
        await repository.terminate(tx, coachId, athleteId);
      });
    },

    createInvite(coachId: string, body: CreateInviteBody) {
      return withTenant(db, coachId, async (tx) => {
        const maxAthletes = await repository.getMaxAthletes(tx, coachId);

        if (maxAthletes !== null) {
          const activeCount = await repository.countActiveRelations(tx, coachId);

          if (activeCount >= maxAthletes) {
            throw new ConflictError('ATHLETE_LIMIT_REACHED', 'You have reached your athlete limit.');
          }
        }

        const token = randomBytes(32).toString('base64url');
        const invite = await repository.createInvite(tx, {
          coachId,
          tokenHash: hashToken(token),
          email: body.email ?? null,
          expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
        });

        return {
          id: invite.id,
          token,
          deepLink: `ironforge://invite/${token}`,
          email: invite.email,
          expiresAt: invite.expiresAt,
        };
      });
    },

    async getCoachPayment(athleteId: string) {
      const payment = await repository.findActiveCoachPayment(db, athleteId);

      if (!payment) {
        throw new NotFoundError('COACH_NOT_FOUND', 'No active coach found for this athlete.');
      }

      return payment;
    },

    listInvites(coachId: string) {
      return withTenant(db, coachId, (tx) => repository.listPendingInvites(tx, coachId));
    },

    async revokeInvite(coachId: string, inviteId: string) {
      const deleted = await withTenant(db, coachId, (tx) =>
        repository.deletePendingInvite(tx, coachId, inviteId),
      );

      if (!deleted) {
        throw new NotFoundError('INVITE_NOT_FOUND', 'Invite not found.');
      }
    },
  };
}

export type AthleteService = ReturnType<typeof createAthleteService>;
