import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { createPlanTemplatesRepository } from './repository.js';
import {
  createPlanTemplateBodySchema,
  listPlanTemplatesQuerySchema,
  planTemplateIdParamsSchema,
  planTemplateListResponseSchema,
  planTemplateSchema,
  updatePlanTemplateBodySchema,
} from './schema.js';
import { createPlanTemplateService } from './service.js';

export const planTemplatesRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createPlanTemplateService({
    db: app.db,
    repository: createPlanTemplatesRepository(),
  });

  app.get(
    '/plan-templates',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['plan-templates'],
        summary: "List the authenticated coach's plan templates",
        security: [{ bearerAuth: [] }],
        querystring: listPlanTemplatesQuerySchema,
        response: { 200: planTemplateListResponseSchema },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.list(coachId, request.query);
    },
  );

  app.get(
    '/plan-templates/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['plan-templates'],
        summary: 'Get a plan template by id',
        security: [{ bearerAuth: [] }],
        params: planTemplateIdParamsSchema,
        response: { 200: planTemplateSchema },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.getById(coachId, request.params.id);
    },
  );

  app.post(
    '/plan-templates',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['plan-templates'],
        summary: 'Create a plan template',
        security: [{ bearerAuth: [] }],
        body: createPlanTemplateBodySchema,
        response: { 201: planTemplateSchema },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const template = await service.create(coachId, request.body);

      return reply.status(201).send(template);
    },
  );

  app.patch(
    '/plan-templates/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['plan-templates'],
        summary: 'Update a plan template',
        security: [{ bearerAuth: [] }],
        params: planTemplateIdParamsSchema,
        body: updatePlanTemplateBodySchema,
        response: { 200: planTemplateSchema },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.update(coachId, request.params.id, request.body);
    },
  );

  app.delete(
    '/plan-templates/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['plan-templates'],
        summary: 'Soft delete a plan template',
        security: [{ bearerAuth: [] }],
        params: planTemplateIdParamsSchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      await service.remove(coachId, request.params.id);

      return reply.status(204).send(null);
    },
  );
};
