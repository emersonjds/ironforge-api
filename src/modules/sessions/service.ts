import type { AuthenticatedUser } from '../../shared/auth/guard.js';
import type { Database } from '../../shared/db/client.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/http/errors.js';
import { type Transaction, withTenant } from '../../shared/tenancy/with-tenant.js';
import type { NotificationsService } from '../notifications/service.js';
import type { SessionRecord, SessionsRepository, SetLogRecord } from './repository.js';
import type {
  ListSessionsQuery,
  LoadHistoryQuery,
  LoadHistorySummaryQuery,
  LogSetBody,
  PersonalRecordsQuery,
  StartSessionBody,
  UpdateSessionBody,
  UpdateSetBody,
} from './schema.js';

const UNIQUE_VIOLATION = '23505';

function hasPostgresCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function isUniqueViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;

  return hasPostgresCode(error, UNIQUE_VIOLATION) || hasPostgresCode(cause, UNIQUE_VIOLATION);
}

type AthleteScope = { role: 'athlete'; athleteId: string };
type CoachScope = { role: 'coach'; coachId: string; athleteId: string };

export function createSessionsService(deps: {
  repository: SessionsRepository;
  db: Database;
  notifications: NotificationsService;
}) {
  const { repository, db, notifications } = deps;

  function resolveScope(user: AuthenticatedUser, queryAthleteId?: string): AthleteScope | CoachScope {
    if (user.coachId) {
      if (!queryAthleteId) {
        throw new BadRequestError(
          'ATHLETE_ID_REQUIRED',
          'athleteId query parameter is required for a coach.',
        );
      }

      return { role: 'coach', coachId: user.coachId, athleteId: queryAthleteId };
    }

    if (user.athleteId) {
      return { role: 'athlete', athleteId: user.athleteId };
    }

    throw new ForbiddenError();
  }

  function runAsCoach<T>(coachId: string, athleteId: string, fn: (tx: Transaction) => Promise<T>) {
    return withTenant(db, coachId, async (tx) => {
      const active = await repository.findActiveRelation(tx, coachId, athleteId);

      if (!active) {
        throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found.');
      }

      return fn(tx);
    });
  }

  return {
    async start(athleteId: string, body: StartSessionBody) {
      if (body.assignedPlanId) {
        const plan = await repository.findAssignedPlanForAthlete(body.assignedPlanId, athleteId);

        if (!plan) {
          throw new NotFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found.');
        }
      }

      return repository.insertSession(athleteId, body);
    },

    async update(athleteId: string, id: string, patch: UpdateSessionBody) {
      return db.transaction(async (tx) => {
        const existing = await repository.findOwnSession(tx, athleteId, id);

        if (!existing) {
          throw new NotFoundError('SESSION_NOT_FOUND', 'Session not found.');
        }

        const updated = await repository.updateSession(tx, id, patch);

        // A savepoint, not the outer transaction: the athlete's own workout
        // completion must commit even if notifying the coach fails.
        if (!existing.endedAt && updated.endedAt) {
          await tx
            .transaction((savepoint) =>
              notifications.notifySessionCompleted(savepoint, { athleteId, sessionId: id }),
            )
            .catch(() => undefined);
        }

        return updated;
      });
    },

    async logSet(athleteId: string, sessionId: string, body: LogSetBody) {
      const session = await repository.findOwnSession(db, athleteId, sessionId);

      if (!session) {
        throw new NotFoundError('SESSION_NOT_FOUND', 'Session not found.');
      }

      try {
        return await repository.createSetWithHistory(athleteId, sessionId, body);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError('SET_ALREADY_EXISTS', 'A set with this id already exists.');
        }

        throw error;
      }
    },

    async correctSet(athleteId: string, setId: string, patch: UpdateSetBody) {
      const current = await requireOwnSet(athleteId, setId);

      return repository.updateSetWithHistory(current, patch);
    },

    async removeSet(athleteId: string, setId: string) {
      await requireOwnSet(athleteId, setId);
      await repository.softDeleteSetWithHistory(setId);
    },

    async list(user: AuthenticatedUser, query: ListSessionsQuery) {
      const scope = resolveScope(user, query.athleteId);

      const { items, total } =
        scope.role === 'coach'
          ? await runAsCoach(scope.coachId, scope.athleteId, (tx) =>
              repository.listSessionsFor(tx, scope.athleteId, query),
            )
          : await repository.listSessionsFor(db, scope.athleteId, query);

      return { items, total, limit: query.limit, offset: query.offset };
    },

    async getById(
      user: AuthenticatedUser,
      sessionId: string,
    ): Promise<{ session: SessionRecord; sets: SetLogRecord[] }> {
      const detail = await repository.findSessionDetail(db, sessionId);

      if (!detail) {
        throw new NotFoundError('SESSION_NOT_FOUND', 'Session not found.');
      }

      if (user.athleteId && detail.session.athleteId === user.athleteId) {
        return detail;
      }

      if (user.coachId) {
        const active = await withTenant(db, user.coachId, (tx) =>
          repository.findActiveRelation(tx, user.coachId!, detail.session.athleteId),
        );

        if (active) {
          return detail;
        }
      }

      throw new NotFoundError('SESSION_NOT_FOUND', 'Session not found.');
    },

    async loadHistory(user: AuthenticatedUser, query: LoadHistoryQuery) {
      const scope = resolveScope(user, query.athleteId);

      return scope.role === 'coach'
        ? runAsCoach(scope.coachId, scope.athleteId, (tx) =>
            repository.findLoadHistory(tx, scope.athleteId, query.exerciseId, query.limit, query.offset),
          )
        : repository.findLoadHistory(db, scope.athleteId, query.exerciseId, query.limit, query.offset);
    },

    async personalRecords(user: AuthenticatedUser, query: PersonalRecordsQuery) {
      const scope = resolveScope(user, query.athleteId);

      return scope.role === 'coach'
        ? runAsCoach(scope.coachId, scope.athleteId, (tx) =>
            repository.findPersonalRecords(tx, scope.athleteId, query.exerciseId),
          )
        : repository.findPersonalRecords(db, scope.athleteId, query.exerciseId);
    },

    async summary(user: AuthenticatedUser, query: LoadHistorySummaryQuery) {
      const scope = resolveScope(user, query.athleteId);

      const weeks = await (scope.role === 'coach'
        ? runAsCoach(scope.coachId, scope.athleteId, (tx) =>
            repository.findWeeklySummary(tx, scope.athleteId, query.weeks),
          )
        : repository.findWeeklySummary(db, scope.athleteId, query.weeks));

      return { weeks: weeks.reverse() };
    },
  };

  async function requireOwnSet(athleteId: string, setId: string) {
    const current = await repository.findSetOwnedByAthlete(athleteId, setId);

    if (!current) {
      throw new NotFoundError('SET_NOT_FOUND', 'Set not found.');
    }

    return current;
  }
}

export type SessionsService = ReturnType<typeof createSessionsService>;
