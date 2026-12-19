import { randomBytes } from 'node:crypto';
import { hashToken } from '../../shared/auth/tokens.js';
import type { Database } from '../../shared/db/client.js';
import { ConflictError, NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { AthleteRepository } from './repository.js';
import type { AthleteListQuery, CreateInviteBody, UpdateAthleteBody, UpdateAthleteMeBody } from './schema.js';

const INVITE_TTL_DAYS = 7;

export interface InviteMailer {
  sendInvite: (params: { to: string; coachName: string; deepLink: string; expiresAt: Date }) => Promise<void>;
}

export function createAthleteService(deps: {
  db: Database;
  repository: AthleteRepository;
  mailer?: InviteMailer;
  onMailError?: (error: unknown) => void;
}) {
  const { db, repository, mailer, onMailError } = deps;

  async function requireAthlete(tx: Transaction, coachId: string, athleteId: string, status?: 'active') {
    const athlete = await repository.findForCoach(tx, coachId, athleteId, status);

    if (!athlete) {
      throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found.');
    }

    return athlete;
  }

  async function getOwnProfile(athleteId: string) {
    const profile = await repository.findOwnProfile(db, athleteId);

    if (!profile) {
      throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found.');
    }

    return profile;
  }

  return {
    getOwnProfile,

    async updateOwnProfile(athleteId: string, patch: UpdateAthleteMeBody) {
      await repository.updateProfile(db, athleteId, patch);

      return getOwnProfile(athleteId);
    },

    list(coachId: string, query: AthleteListQuery) {
      return withTenant(db, coachId, (tx) => repository.listForCoach(tx, coachId, query));
    },

    get(coachId: string, athleteId: string) {
      return withTenant(db, coachId, (tx) => requireAthlete(tx, coachId, athleteId));
    },

    update(coachId: string, athleteId: string, patch: UpdateAthleteBody) {
      return withTenant(db, coachId, async (tx) => {
        const { phone, ...profilePatch } = patch;
        await requireAthlete(tx, coachId, athleteId, 'active');
        await repository.updateProfile(tx, athleteId, profilePatch);
        if (phone !== undefined) await repository.updatePhone(tx, coachId, athleteId, phone);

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
          phone: body.phone ?? null,
          expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
        });

        const deepLink = `ironforge://invite/${token}`;

        if (mailer && invite.email) {
          const coachName = await repository.findDisplayName(tx, coachId);

          // The link is always returned so the coach can send it by hand.
          // A provider outage must not fail invite creation.
          void mailer
            .sendInvite({
              to: invite.email,
              coachName: coachName ?? 'Seu personal',
              deepLink,
              expiresAt: invite.expiresAt,
            })
            .catch((error: unknown) => onMailError?.(error));
        }

        return {
          id: invite.id,
          token,
          deepLink,
          email: invite.email,
          phone: invite.phone,
          expiresAt: invite.expiresAt,
        };
      });
    },

    async getCoachPayment(athleteId: string) {
      const coachId = await repository.findActiveCoachId(db, athleteId);
      const payment = coachId
        ? await withTenant(db, coachId, (tx) => repository.findCoachPayment(tx, coachId))
        : undefined;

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
