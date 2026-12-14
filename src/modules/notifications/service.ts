import type { Database } from '../../shared/db/client.js';
import { NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { NotificationsRepository } from './repository.js';
import type { ListNotificationsQuery } from './schema.js';

type Queryable = Database | Transaction;

export function createNotificationsService(deps: { repository: NotificationsRepository; db: Database }) {
  const { repository, db } = deps;

  return {
    async notifySessionCompleted(exec: Queryable, params: { athleteId: string; sessionId: string }) {
      const coachId = await repository.findActiveCoachForAthlete(exec, params.athleteId);

      if (!coachId) {
        return;
      }

      await repository.insertSessionCompleted(exec, {
        coachId,
        athleteId: params.athleteId,
        sessionId: params.sessionId,
      });
    },

    list(coachId: string, query: ListNotificationsQuery) {
      return withTenant(db, coachId, async (tx) => {
        const { items, total, unreadCount } = await repository.listForCoach(tx, coachId, query);

        return { items, total, limit: query.limit, offset: query.offset, unreadCount };
      });
    },

    markRead(coachId: string, ids?: string[]) {
      return withTenant(db, coachId, async (tx) => {
        if (!ids || ids.length === 0) {
          const updated = await repository.markAllRead(tx, coachId);

          return { updated };
        }

        const uniqueIds = [...new Set(ids)];
        const owned = await repository.findOwnedIds(tx, coachId, uniqueIds);

        if (owned.length !== uniqueIds.length) {
          throw new NotFoundError('NOTIFICATION_NOT_FOUND', 'Notification not found.');
        }

        const updated = await repository.markRead(tx, coachId, uniqueIds);

        return { updated };
      });
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
