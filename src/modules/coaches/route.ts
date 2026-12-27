import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createCoachRepository } from './repository.js';
import {
  coachDashboardSchema,
  coachProfileSchema,
  coachRetentionSchema,
  dashboardQuerySchema,
  publicCoachSchema,
  retentionQuerySchema,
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
    '/coaches/me/retention',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['coaches'],
        operationId: 'getCoachRetention',
        summary: 'List active athletes at risk of dropping out, with the reasons',
        description:
          'Reasons: `inactive` when an athlete with an active plan has no ended session in the last `inactiveDays` days ' +
          '(`days` since the last one, null if never trained); `load_stalled` when an exercise was logged in at least 3 ' +
          'distinct ended sessions in the last 21 days and its top set weight there is at most the top weight of the 21 days ' +
          'before (which must have at least one set), ignoring exercises logged only at zero load, at most 2 per athlete, ' +
          'heaviest first; `plan_ending` when an active ' +
          'plan ends in the next 14 days. Only athletes with a reason, inactive first (never trained, then most days), ' +
          'then load_stalled, then plan_ending; at most 50.',
        security: [{ bearerAuth: [] }],
        querystring: retentionQuerySchema,
        response: { 200: coachRetentionSchema, ...errorResponses(401, 403, 422) },
      },
    },
    async (request) =>
      service.getRetention(requireCoach(request), request.query.inactiveDays, request.query.tz),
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
