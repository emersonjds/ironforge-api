import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponses } from '../../shared/http/openapi.js';
import { createLeadsRepository } from './repository.js';
import { createLeadBodySchema, leadReceivedSchema } from './schema.js';
import { createLeadsService } from './service.js';

export const leadsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createLeadsService({ repository: createLeadsRepository(app.db) });

  app.post(
    '/leads',
    {
      config:
        app.env.NODE_ENV === 'test'
          ? undefined
          : { rateLimit: { max: 5, timeWindow: '15 minutes', hook: 'onRequest' } },
      schema: {
        tags: ['leads'],
        operationId: 'createLead',
        summary: 'Receive a landing page lead with LGPD consent',
        description:
          'Public. Every valid body answers 202 received, including a filled honeypot and a repeat of the same email within 24 hours, which store nothing.',
        body: createLeadBodySchema,
        response: { 202: leadReceivedSchema, ...errorResponses(422, 429) },
      },
    },
    async (request, reply) => {
      const leadId = await service.receive(request.body);
      if (leadId) {
        const { audience, studentRange } = request.body;
        request.log.info({ leadId, audience, studentRange }, 'lead received');
      }

      return reply.status(202).send({ status: 'received' });
    },
  );
};
