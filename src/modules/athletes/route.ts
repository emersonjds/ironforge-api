import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { createAthleteRepository } from './repository.js';
import {
  athleteListQuerySchema,
  athleteParamsSchema,
  athleteSchema,
  createInviteBodySchema,
  inviteParamsSchema,
  inviteResponseSchema,
  pendingInviteSchema,
  updateAthleteBodySchema,
} from './schema.js';
import { createAthleteService } from './service.js';

export const athletesRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createAthleteService({ db: app.db, repository: createAthleteRepository() });

  app.get(
    '/athletes',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: "List the authenticated coach's athletes",
        security: [{ bearerAuth: [] }],
        querystring: athleteListQuerySchema,
        response: { 200: z.array(athleteSchema) },
      },
    },
    async (request) => service.list(requireCoach(request), request.query.status),
  );

  app.get(
    '/athletes/invites',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: "List the authenticated coach's pending invites",
        security: [{ bearerAuth: [] }],
        response: { 200: z.array(pendingInviteSchema) },
      },
    },
    async (request) => service.listInvites(requireCoach(request)),
  );

  app.post(
    '/athletes/invites',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: 'Create an athlete invite',
        security: [{ bearerAuth: [] }],
        body: createInviteBodySchema,
        response: { 201: inviteResponseSchema },
      },
    },
    async (request, reply) => {
      const invite = await service.createInvite(requireCoach(request), request.body);

      return reply.status(201).send(invite);
    },
  );

  app.delete(
    '/athletes/invites/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: 'Revoke a pending athlete invite',
        security: [{ bearerAuth: [] }],
        params: inviteParamsSchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await service.revokeInvite(requireCoach(request), request.params.id);

      return reply.status(204).send(null);
    },
  );

  app.get(
    '/athletes/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: 'Get one athlete of the authenticated coach',
        security: [{ bearerAuth: [] }],
        params: athleteParamsSchema,
        response: { 200: athleteSchema },
      },
    },
    async (request) => service.get(requireCoach(request), request.params.id),
  );

  app.patch(
    '/athletes/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: 'Update one athlete of the authenticated coach',
        security: [{ bearerAuth: [] }],
        params: athleteParamsSchema,
        body: updateAthleteBodySchema,
        response: { 200: athleteSchema },
      },
    },
    async (request) => service.update(requireCoach(request), request.params.id, request.body),
  );

  app.delete(
    '/athletes/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        summary: 'Terminate the coaching relation with an athlete',
        security: [{ bearerAuth: [] }],
        params: athleteParamsSchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await service.remove(requireCoach(request), request.params.id);

      return reply.status(204).send(null);
    },
  );
};
