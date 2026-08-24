import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createAuthRepository } from './repository.js';
import {
  authResponseSchema,
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
  userSchema,
} from './schema.js';
import { createAuthService } from './service.js';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createAuthService({
    repository: createAuthRepository(app.db),
    signAccessToken: (payload) => app.jwt.sign(payload),
    refreshTokenTtlDays: app.env.REFRESH_TOKEN_TTL_DAYS,
  });

  app.post(
    '/auth/register',
    {
      schema: {
        tags: ['auth'],
        operationId: 'registerUser',
        summary: 'Create a user with a coach or athlete profile',
        description:
          'An athlete profile may carry an invite token; an invalid, expired or mismatched token fails with 400, and a coach at their athlete limit fails with 409.',
        body: registerBodySchema,
        response: { 201: authResponseSchema, ...errorResponses(400, 409, 422) },
      },
    },
    async (request, reply) => {
      const session = await service.register(request.body);

      return reply.status(201).send(session);
    },
  );

  app.post(
    '/auth/login',
    {
      schema: {
        tags: ['auth'],
        operationId: 'loginUser',
        summary: 'Exchange credentials for tokens',
        body: loginBodySchema,
        response: { 200: authResponseSchema, ...errorResponses(401, 422) },
      },
    },
    async (request) => service.login(request.body),
  );

  app.post(
    '/auth/refresh',
    {
      schema: {
        tags: ['auth'],
        operationId: 'refreshSession',
        summary: 'Rotate a refresh token',
        description:
          'Reusing an already-rotated token revokes the whole token family as a theft signal.',
        body: refreshBodySchema,
        response: { 200: authResponseSchema, ...errorResponses(401, 422) },
      },
    },
    async (request) => service.refresh(request.body.refreshToken),
  );

  app.post(
    '/auth/logout',
    {
      schema: {
        tags: ['auth'],
        operationId: 'logoutUser',
        summary: 'Revoke a refresh token',
        body: refreshBodySchema,
        response: { 204: z.null(), ...errorResponses(422) },
      },
    },
    async (request, reply) => {
      await service.logout(request.body.refreshToken);

      return reply.status(204).send(null);
    },
  );

  app.get(
    '/auth/me',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['auth'],
        operationId: 'getCurrentUser',
        summary: 'Current user with its profiles',
        security: [{ bearerAuth: [] }],
        response: { 200: userSchema, ...errorResponses(401, 404) },
      },
    },
    async (request) => service.me(request.user.sub),
  );
};
