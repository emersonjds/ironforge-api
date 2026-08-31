import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createNotificationsRepository } from './repository.js';
import {
  listNotificationsQuerySchema,
  markNotificationsReadBodySchema,
  markNotificationsReadResponseSchema,
  notificationListResponseSchema,
} from './schema.js';
import { createNotificationsService } from './service.js';

export const notificationsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createNotificationsService({
    repository: createNotificationsRepository(),
    db: app.db,
  });

  app.get(
    '/notifications',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['notifications'],
        operationId: 'listNotifications',
        summary: "List the authenticated coach's notification feed, most recent first",
        security: [{ bearerAuth: [] }],
        querystring: listNotificationsQuerySchema,
        response: { 200: notificationListResponseSchema, ...errorResponses(401, 403) },
      },
    },
    async (request) => service.list(requireCoach(request), request.query),
  );

  app.post(
    '/notifications/read',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['notifications'],
        operationId: 'markNotificationsRead',
        summary: 'Mark notifications as read, all of them or a given list of ids',
        description: 'Omitting `ids` marks every unread notification of the coach as read.',
        security: [{ bearerAuth: [] }],
        body: markNotificationsReadBodySchema,
        response: { 200: markNotificationsReadResponseSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => service.markRead(requireCoach(request), request.body.ids),
  );
};
