import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireAthlete, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createDietsRepository } from './repository.js';
import {
  assignDietBodySchema,
  assignedDietSchema,
  athleteIdParamsSchema,
  bulkAssignDietBodySchema,
  bulkAssignDietResponseSchema,
  createDietTemplateBodySchema,
  dietTemplateIdParamsSchema,
  dietTemplateListResponseSchema,
  dietTemplateSchema,
  listDietTemplatesQuerySchema,
  updateDietTemplateBodySchema,
} from './schema.js';
import { createDietsService } from './service.js';

export const dietsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createDietsService({
    db: app.db,
    repository: createDietsRepository(),
  });

  app.get(
    '/diet-templates',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'listDietTemplates',
        summary: "List the authenticated coach's diet templates",
        security: [{ bearerAuth: [] }],
        querystring: listDietTemplatesQuerySchema,
        response: { 200: dietTemplateListResponseSchema, ...errorResponses(401, 403) },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.list(coachId, request.query);
    },
  );

  app.post(
    '/diet-templates',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'createDietTemplate',
        summary: 'Create a diet template',
        description: 'Content is free text written by the coach, not a nutrition structure.',
        security: [{ bearerAuth: [] }],
        body: createDietTemplateBodySchema,
        response: { 201: dietTemplateSchema, ...errorResponses(401, 403, 422) },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const template = await service.create(coachId, request.body);

      return reply.status(201).send(template);
    },
  );

  app.get(
    '/diet-templates/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'getDietTemplate',
        summary: 'Get a diet template by id',
        security: [{ bearerAuth: [] }],
        params: dietTemplateIdParamsSchema,
        response: { 200: dietTemplateSchema, ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.getById(coachId, request.params.id);
    },
  );

  app.patch(
    '/diet-templates/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'updateDietTemplate',
        summary: 'Update a diet template',
        description:
          'Editing a template never touches diets already assigned from it; those keep their frozen snapshot.',
        security: [{ bearerAuth: [] }],
        params: dietTemplateIdParamsSchema,
        body: updateDietTemplateBodySchema,
        response: { 200: dietTemplateSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.update(coachId, request.params.id, request.body);
    },
  );

  app.delete(
    '/diet-templates/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'deleteDietTemplate',
        summary: 'Soft delete a diet template',
        security: [{ bearerAuth: [] }],
        params: dietTemplateIdParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      await service.remove(coachId, request.params.id);

      return reply.status(204).send(null);
    },
  );

  app.post(
    '/diet-templates/:id/assign',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'assignDietTemplate',
        summary: 'Assign a diet template to a single athlete',
        description:
          'Copies the template name and content into a frozen snapshot; later edits to the template do not affect this assignment.',
        security: [{ bearerAuth: [] }],
        params: dietTemplateIdParamsSchema,
        body: assignDietBodySchema,
        response: { 201: assignedDietSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const assigned = await service.assign(coachId, request.params.id, request.body);

      return reply.status(201).send(assigned);
    },
  );

  app.post(
    '/diet-templates/:id/bulk-assign',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'bulkAssignDietTemplate',
        summary: 'Assign a diet template to many athletes in one transaction',
        description:
          'All-or-nothing: if any athlete is invalid, or the batch exceeds the size limit, no assignment is created.',
        security: [{ bearerAuth: [] }],
        params: dietTemplateIdParamsSchema,
        body: bulkAssignDietBodySchema,
        response: { 201: bulkAssignDietResponseSchema, ...errorResponses(400, 401, 403, 404, 422) },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const items = await service.bulkAssign(coachId, request.params.id, request.body);

      return reply.status(201).send({ items });
    },
  );

  app.get(
    '/athletes/:id/diet',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'getAthleteDiet',
        summary: "Get one athlete's current diet",
        security: [{ bearerAuth: [] }],
        params: athleteIdParamsSchema,
        response: { 200: assignedDietSchema, ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.getCurrentForCoach(coachId, request.params.id);
    },
  );

  app.get(
    '/athletes/me/diet',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['diets'],
        operationId: 'getOwnDiet',
        summary: "Get the authenticated athlete's current diet",
        security: [{ bearerAuth: [] }],
        response: { 200: assignedDietSchema, ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => service.getCurrentForAthlete(requireAthlete(request)),
  );
};
