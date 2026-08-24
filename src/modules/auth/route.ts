import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate } from '../../shared/auth/guard.js';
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
        summary: 'Create a user with a coach or athlete profile',
        body: registerBodySchema,
        response: { 201: authResponseSchema },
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
        summary: 'Exchange credentials for tokens',
        body: loginBodySchema,
        response: { 200: authResponseSchema },
      },
    },
    async (request) => service.login(request.body),
  );

  app.post(
    '/auth/refresh',
    {
      schema: {
        tags: ['auth'],
        summary: 'Rotate a refresh token',
        body: refreshBodySchema,
        response: { 200: authResponseSchema },
      },
    },
    async (request) => service.refresh(request.body.refreshToken),
  );

  app.post(
    '/auth/logout',
    {
      schema: {
        tags: ['auth'],
        summary: 'Revoke a refresh token',
        body: refreshBodySchema,
        response: { 204: z.null() },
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
        summary: 'Current user with its profiles',
        security: [{ bearerAuth: [] }],
        response: { 200: userSchema },
      },
    },
    async (request) => service.me(request.user.sub),
  );
};
