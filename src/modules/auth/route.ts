import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate } from '../../shared/auth/guard.js';
import { callerRateLimiter, credentialRateLimiters } from '../../shared/http/auth-rate-limit.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createAuthRepository } from './repository.js';
import { createEmailClient } from '../../shared/email/client.js';
import { passwordReset } from '../../shared/email/templates.js';
import {
  authResponseSchema,
  forgotPasswordBodySchema,
  invitePreviewSchema,
  inviteTokenParamsSchema,
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
  userSchema,
} from './schema.js';
import { createAuthService, PASSWORD_RESET_TTL_MINUTES } from './service.js';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const email = createEmailClient(app.env);
  const service = createAuthService({
    repository: createAuthRepository(app.db),
    signAccessToken: (payload) => app.jwt.sign(payload),
    refreshTokenTtlDays: app.env.REFRESH_TOKEN_TTL_DAYS,
    sendPasswordReset: ({ to, token }) =>
      email.send(
        passwordReset({
          to,
          resetLink: `${app.env.WEB_APP_URL}/reset-password?token=${token}`,
          expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
        }),
      ),
  });

  // Guessing an address here is cheap and the reset mail is the payload, so
  // these two get a far tighter budget than the global limit.
  const resetRateLimit =
    app.env.NODE_ENV === 'test'
      ? undefined
      : { rateLimit: { max: 5, timeWindow: '15 minutes' } };

  app.post(
    '/auth/register',
    {
      preHandler: credentialRateLimiters(app),
      schema: {
        tags: ['auth'],
        operationId: 'registerUser',
        summary: 'Create a user with a coach or athlete profile',
        description:
          'An athlete profile may carry an invite token; an invalid, expired or mismatched token fails with 400, and a coach at their athlete limit fails with 409.',
        body: registerBodySchema,
        response: { 201: authResponseSchema, ...errorResponses(400, 409, 422, 429) },
      },
    },
    async (request, reply) => {
      const session = await service.register(request.body);

      return reply.status(201).send(session);
    },
  );

  app.get(
    '/invites/:token',
    {
      config:
        app.env.NODE_ENV === 'test' ? undefined : { rateLimit: { max: 20, timeWindow: '15 minutes' } },
      schema: {
        tags: ['auth'],
        operationId: 'previewInvite',
        summary: 'Show who sent an athlete invite before sign-up',
        description:
          'Public. An unknown, revoked or already accepted token fails with INVALID_INVITE and an expired one with INVITE_EXPIRED, the same codes registration uses.',
        params: inviteTokenParamsSchema,
        response: { 200: invitePreviewSchema, ...errorResponses(400, 404, 422, 429) },
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      return service.previewInvite(request.params.token);
    },
  );

  app.post(
    '/auth/login',
    {
      preHandler: credentialRateLimiters(app),
      schema: {
        tags: ['auth'],
        operationId: 'loginUser',
        summary: 'Exchange credentials for tokens',
        description:
          'An account locked out after repeated failed attempts fails with 401 ACCOUNT_LOCKED until the lockout expires.',
        body: loginBodySchema,
        response: { 200: authResponseSchema, ...errorResponses(401, 422, 429) },
      },
    },
    async (request) => service.login(request.body),
  );

  app.post(
    '/auth/refresh',
    {
      preHandler: callerRateLimiter(app),
      schema: {
        tags: ['auth'],
        operationId: 'refreshSession',
        summary: 'Rotate a refresh token',
        description:
          'Reusing an already-rotated token revokes the whole token family as a theft signal.',
        body: refreshBodySchema,
        response: { 200: authResponseSchema, ...errorResponses(401, 422, 429) },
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

  app.post(
    '/auth/forgot-password',
    {
      config: resetRateLimit,
      schema: {
        tags: ['auth'],
        operationId: 'forgotPassword',
        summary: 'Request a password reset link',
        description:
          'Always answers 202, whether or not the address is registered. Revealing which emails exist would turn this into an account enumeration oracle.',
        body: forgotPasswordBodySchema,
        response: { 202: z.null(), ...errorResponses(422) },
      },
    },
    async (request, reply) => {
      await service.requestPasswordReset(request.body.email);

      return reply.status(202).send(null);
    },
  );

  app.post(
    '/auth/reset-password',
    {
      config: resetRateLimit,
      schema: {
        tags: ['auth'],
        operationId: 'resetPassword',
        summary: 'Set a new password from a reset link',
        description:
          'Single use. Applying the new password also revokes every refresh token the user holds, so a stolen session does not survive the reset.',
        body: resetPasswordBodySchema,
        response: { 204: z.null(), ...errorResponses(400, 422) },
      },
    },
    async (request, reply) => {
      await service.resetPassword(request.body.token, request.body.password);

      return reply.status(204).send(null);
    },
  );
};
