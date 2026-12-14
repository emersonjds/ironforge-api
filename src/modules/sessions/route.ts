import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireAthlete } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createNotificationsRepository } from '../notifications/repository.js';
import { createNotificationsService } from '../notifications/service.js';
import { createSessionsRepository } from './repository.js';
import {
  listSessionsQuerySchema,
  loadHistoryEntrySchema,
  loadHistoryQuerySchema,
  loadHistorySummaryQuerySchema,
  loadHistorySummarySchema,
  logSetBodySchema,
  personalRecordSchema,
  personalRecordsQuerySchema,
  sessionDetailSchema,
  sessionIdParamsSchema,
  sessionListResponseSchema,
  sessionSchema,
  setIdParamsSchema,
  setLogSchema,
  startSessionBodySchema,
  updateSessionBodySchema,
  updateSetBodySchema,
} from './schema.js';
import { createSessionsService } from './service.js';

export const sessionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const notifications = createNotificationsService({
    repository: createNotificationsRepository(),
    db: app.db,
  });

  const service = createSessionsService({
    repository: createSessionsRepository(app.db),
    db: app.db,
    notifications,
  });

  app.post(
    '/sessions',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'startSession',
        summary: 'Start a training session for the authenticated athlete',
        security: [{ bearerAuth: [] }],
        body: startSessionBodySchema,
        response: { 201: sessionSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request, reply) => {
      const athleteId = requireAthlete(request);
      const session = await service.start(athleteId, request.body);

      return reply.status(201).send(session);
    },
  );

  app.patch(
    '/sessions/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'updateSession',
        summary: "Update the authenticated athlete's own session",
        security: [{ bearerAuth: [] }],
        params: sessionIdParamsSchema,
        body: updateSessionBodySchema,
        response: { 200: sessionSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => {
      const athleteId = requireAthlete(request);

      return service.update(athleteId, request.params.id, request.body);
    },
  );

  app.post(
    '/sessions/:id/sets',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'logSet',
        summary: 'Log a set for the authenticated athlete, idempotent by client-supplied id',
        description:
          'Retrying with the same `id` never duplicates the set; it responds with 409 instead of a fresh 201.',
        security: [{ bearerAuth: [] }],
        params: sessionIdParamsSchema,
        body: logSetBodySchema,
        response: { 201: setLogSchema, ...errorResponses(401, 403, 404, 409, 422) },
      },
    },
    async (request, reply) => {
      const athleteId = requireAthlete(request);
      const set = await service.logSet(athleteId, request.params.id, request.body);

      return reply.status(201).send(set);
    },
  );

  app.patch(
    '/sets/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'updateSet',
        summary: 'Correct a previously logged set',
        security: [{ bearerAuth: [] }],
        params: setIdParamsSchema,
        body: updateSetBodySchema,
        response: { 200: setLogSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => {
      const athleteId = requireAthlete(request);

      return service.correctSet(athleteId, request.params.id, request.body);
    },
  );

  app.delete(
    '/sets/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'deleteSet',
        summary: 'Soft delete a set and invalidate its load history entry',
        security: [{ bearerAuth: [] }],
        params: setIdParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const athleteId = requireAthlete(request);
      await service.removeSet(athleteId, request.params.id);

      return reply.status(204).send(null);
    },
  );

  app.get(
    '/sessions',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'listSessions',
        summary: "List the athlete's own sessions, or a coach's athlete's sessions",
        description: 'A coach caller must pass `athleteId`; omitting it fails with 400.',
        security: [{ bearerAuth: [] }],
        querystring: listSessionsQuerySchema,
        response: { 200: sessionListResponseSchema, ...errorResponses(400, 401, 403) },
      },
    },
    async (request) => service.list(request.user, request.query),
  );

  app.get(
    '/sessions/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'getSession',
        summary: 'Get a session with its sets',
        security: [{ bearerAuth: [] }],
        params: sessionIdParamsSchema,
        response: { 200: sessionDetailSchema, ...errorResponses(401, 404) },
      },
    },
    async (request) => {
      const { session, sets } = await service.getById(request.user, request.params.id);

      return { ...session, sets };
    },
  );

  app.get(
    '/load-history',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'listLoadHistory',
        summary:
          'List the most recent non-invalidated load history entries, across all exercises or filtered by one',
        description:
          'Warmup sets never create a load history entry, so they never appear here. Omitting `exerciseId` returns the series across every exercise. A coach caller must pass `athleteId`.',
        security: [{ bearerAuth: [] }],
        querystring: loadHistoryQuerySchema,
        response: { 200: z.array(loadHistoryEntrySchema), ...errorResponses(400, 401, 403) },
      },
    },
    async (request) => service.loadHistory(request.user, request.query),
  );

  app.get(
    '/load-history/summary',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'getLoadHistorySummary',
        summary: 'Weekly volume and top load, aggregated across all exercises',
        description:
          'Volume is sum(weight * reps) per ISO week and top load is the heaviest single set that week, both aggregated in the database. A coach caller must pass `athleteId`.',
        security: [{ bearerAuth: [] }],
        querystring: loadHistorySummaryQuerySchema,
        response: { 200: loadHistorySummarySchema, ...errorResponses(400, 401, 403) },
      },
    },
    async (request) => service.summary(request.user, request.query),
  );

  app.get(
    '/load-history/personal-records',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        operationId: 'listPersonalRecords',
        summary: 'Best set per exercise by weight, tie-broken by reps',
        description:
          'Warmup sets are excluded, since they never enter load history. A coach caller must pass `athleteId`.',
        security: [{ bearerAuth: [] }],
        querystring: personalRecordsQuerySchema,
        response: { 200: z.array(personalRecordSchema), ...errorResponses(400, 401, 403) },
      },
    },
    async (request) => service.personalRecords(request.user, request.query),
  );
};
