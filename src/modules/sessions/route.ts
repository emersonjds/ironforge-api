import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireAthlete } from '../../shared/auth/guard.js';
import { createSessionsRepository } from './repository.js';
import { createSessionsService } from './service.js';
import {
  listSessionsQuerySchema,
  loadHistoryEntrySchema,
  loadHistoryQuerySchema,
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

export const sessionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createSessionsService({
    repository: createSessionsRepository(app.db),
    db: app.db,
  });

  app.post(
    '/sessions',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        summary: 'Start a training session for the authenticated athlete',
        security: [{ bearerAuth: [] }],
        body: startSessionBodySchema,
        response: { 201: sessionSchema },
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
        summary: "Update the authenticated athlete's own session",
        security: [{ bearerAuth: [] }],
        params: sessionIdParamsSchema,
        body: updateSessionBodySchema,
        response: { 200: sessionSchema },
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
        summary: 'Log a set for the authenticated athlete, idempotent by client-supplied id',
        security: [{ bearerAuth: [] }],
        params: sessionIdParamsSchema,
        body: logSetBodySchema,
        response: { 201: setLogSchema },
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
        summary: 'Correct a previously logged set',
        security: [{ bearerAuth: [] }],
        params: setIdParamsSchema,
        body: updateSetBodySchema,
        response: { 200: setLogSchema },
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
        summary: 'Soft delete a set and invalidate its load history entry',
        security: [{ bearerAuth: [] }],
        params: setIdParamsSchema,
        response: { 204: z.null() },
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
        summary: "List the athlete's own sessions, or a coach's athlete's sessions",
        security: [{ bearerAuth: [] }],
        querystring: listSessionsQuerySchema,
        response: { 200: sessionListResponseSchema },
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
        summary: 'Get a session with its sets',
        security: [{ bearerAuth: [] }],
        params: sessionIdParamsSchema,
        response: { 200: sessionDetailSchema },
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
        summary: 'List the most recent non-invalidated load history entries for an exercise',
        security: [{ bearerAuth: [] }],
        querystring: loadHistoryQuerySchema,
        response: { 200: z.array(loadHistoryEntrySchema) },
      },
    },
    async (request) => service.loadHistory(request.user, request.query),
  );

  app.get(
    '/load-history/personal-records',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['sessions'],
        summary: 'Best set per exercise by weight, tie-broken by reps',
        security: [{ bearerAuth: [] }],
        querystring: personalRecordsQuerySchema,
        response: { 200: z.array(personalRecordSchema) },
      },
    },
    async (request) => service.personalRecords(request.user, request.query),
  );
};
