import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireAthlete, requireCoach } from '../../shared/auth/guard.js';
import { createEmailClient } from '../../shared/email/client.js';
import { athleteInvite } from '../../shared/email/templates.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createAthleteRepository } from './repository.js';
import {
  athleteListQuerySchema,
  athleteListResponseSchema,
  athleteMeSchema,
  athleteParamsSchema,
  athleteSchema,
  coachPaymentSchema,
  createInviteBodySchema,
  inviteParamsSchema,
  inviteResponseSchema,
  pendingInviteSchema,
  updateAthleteBodySchema,
  updateAthleteMeBodySchema,
} from './schema.js';
import { createAthleteService } from './service.js';

export const athletesRoutes: FastifyPluginAsyncZod = async (app) => {
  const email = createEmailClient(app.env);
  const service = createAthleteService({
    db: app.db,
    repository: createAthleteRepository(),
    mailer: {
      sendInvite: (params) => email.send(athleteInvite(params)),
    },
    onMailError: (error) => app.log.error({ err: error }, 'invite email failed'),
  });

  app.get(
    '/athletes',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'listAthletes',
        summary: "List the authenticated coach's athletes",
        security: [{ bearerAuth: [] }],
        querystring: athleteListQuerySchema,
        response: { 200: athleteListResponseSchema, ...errorResponses(401, 403, 422) },
      },
    },
    async (request) => service.list(requireCoach(request), request.query),
  );

  app.get(
    '/athletes/invites',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'listAthleteInvites',
        summary: "List the authenticated coach's pending invites",
        security: [{ bearerAuth: [] }],
        response: { 200: z.array(pendingInviteSchema), ...errorResponses(401, 403) },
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
        operationId: 'createAthleteInvite',
        summary: 'Create an athlete invite',
        security: [{ bearerAuth: [] }],
        body: createInviteBodySchema,
        response: { 201: inviteResponseSchema, ...errorResponses(401, 403, 409, 422) },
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
        operationId: 'revokeAthleteInvite',
        summary: 'Revoke a pending athlete invite',
        security: [{ bearerAuth: [] }],
        params: inviteParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      await service.revokeInvite(requireCoach(request), request.params.id);

      return reply.status(204).send(null);
    },
  );

  app.get(
    '/athletes/me',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'getOwnAthleteProfile',
        summary: "Get the authenticated athlete's own preferences",
        security: [{ bearerAuth: [] }],
        response: { 200: athleteMeSchema, ...errorResponses(401, 403) },
      },
    },
    async (request) => service.getOwnProfile(requireAthlete(request)),
  );

  app.patch(
    '/athletes/me',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'updateOwnAthleteProfile',
        summary: "Update the authenticated athlete's own preferences",
        security: [{ bearerAuth: [] }],
        body: updateAthleteMeBodySchema,
        response: { 200: athleteMeSchema, ...errorResponses(401, 403, 422) },
      },
    },
    async (request) => service.updateOwnProfile(requireAthlete(request), request.body),
  );

  app.get(
    '/athletes/me/coach-payment',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'getCoachPayment',
        summary: "Get the authenticated athlete's coach payment details (manual Pix)",
        security: [{ bearerAuth: [] }],
        response: { 200: coachPaymentSchema, ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => service.getCoachPayment(requireAthlete(request)),
  );

  app.get(
    '/athletes/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'getAthlete',
        summary: 'Get one athlete of the authenticated coach',
        security: [{ bearerAuth: [] }],
        params: athleteParamsSchema,
        response: { 200: athleteSchema, ...errorResponses(401, 403, 404) },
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
        operationId: 'updateAthlete',
        summary: 'Update one athlete of the authenticated coach',
        security: [{ bearerAuth: [] }],
        params: athleteParamsSchema,
        body: updateAthleteBodySchema,
        response: { 200: athleteSchema, ...errorResponses(401, 403, 404, 422) },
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
        operationId: 'removeAthlete',
        summary: 'Terminate the coaching relation with an athlete',
        security: [{ bearerAuth: [] }],
        params: athleteParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      await service.remove(requireCoach(request), request.params.id);

      return reply.status(204).send(null);
    },
  );
};
