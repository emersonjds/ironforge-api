import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createCoachRepository } from './repository.js';
import {
  coachDashboardSchema,
  coachProfileSchema,
  dashboardQuerySchema,
  publicCoachSchema,
  slugParamsSchema,
  updateCoachBodySchema,
} from './schema.js';
import { createCoachService } from './service.js';

export const coachesRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createCoachService({ db: app.db, repository: createCoachRepository(app.db) });

  app.get(
    '/coaches/me',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['coaches'],
        operationId: 'getCurrentCoach',
        summary: 'Get the authenticated coach profile',
        security: [{ bearerAuth: [] }],
        response: { 200: coachProfileSchema, ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => service.getMe(requireCoach(request)),
  );

  app.patch(
    '/coaches/me',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['coaches'],
        operationId: 'updateCurrentCoach',
        summary: 'Update the authenticated coach profile',
        security: [{ bearerAuth: [] }],
        body: updateCoachBodySchema,
        response: { 200: coachProfileSchema, ...errorResponses(401, 403, 404, 409, 422) },
      },
    },
    async (request) => service.updateMe(requireCoach(request), request.body),
  );

  app.get(
    '/coaches/me/dashboard',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['coaches'],
        operationId: 'getCoachDashboard',
        summary: "Summarize the authenticated coach's day, week, ending plans and athletes needing attention",
        security: [{ bearerAuth: [] }],
        querystring: dashboardQuerySchema,
        response: { 200: coachDashboardSchema, ...errorResponses(401, 403, 422) },
      },
    },
    async (request) => service.getDashboard(requireCoach(request), request.query.tz),
  );

  app.get(
    '/coaches/by-slug/:slug',
    {
      schema: {
        tags: ['coaches'],
        operationId: 'getCoachBySlug',
        summary: 'Get a coach public profile by slug',
        params: slugParamsSchema,
        response: { 200: publicCoachSchema, ...errorResponses(404) },
      },
    },
    async (request) => service.getPublicBySlug(request.params.slug),
  );
};
