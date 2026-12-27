import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createExercisesRepository } from './repository.js';
import {
  createExerciseBodySchema,
  exerciseIdParamsSchema,
  exerciseListResponseSchema,
  exerciseSchema,
  listExercisesQuerySchema,
  updateExerciseBodySchema,
} from './schema.js';
import { createExercisesService } from './service.js';

export const exercisesRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createExercisesService({
    db: app.db,
    repository: createExercisesRepository(),
  });

  app.get(
    '/exercises',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        operationId: 'listExercises',
        summary: 'List exercises visible to the caller',
        description:
          'A coach sees the global catalog plus their own custom exercises. An athlete sees the global catalog plus every exercise in a plan assigned to them, including one the coach deleted later.',
        security: [{ bearerAuth: [] }],
        querystring: listExercisesQuerySchema,
        response: { 200: exerciseListResponseSchema, ...errorResponses(401) },
      },
    },
    async (request) => service.list(request.user, request.query),
  );

  app.get(
    '/exercises/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        operationId: 'getExercise',
        summary: 'Get one exercise visible to the caller',
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        response: { 200: exerciseSchema, ...errorResponses(401, 404) },
      },
    },
    async (request) => service.getById(request.user, request.params.id),
  );

  app.post(
    '/exercises',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        operationId: 'createExercise',
        summary: 'Create a custom exercise owned by the authenticated coach',
        security: [{ bearerAuth: [] }],
        body: createExerciseBodySchema,
        response: { 201: exerciseSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const exercise = await service.create(coachId, request.body);

      return reply.status(201).send(exercise);
    },
  );

  app.patch(
    '/exercises/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        operationId: 'updateExercise',
        summary: "Update the authenticated coach's own custom exercise",
        description: 'Global (non-owned) exercises are immutable and fail with 403.',
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        body: updateExerciseBodySchema,
        response: { 200: exerciseSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.update(coachId, request.params.id, request.body);
    },
  );

  app.delete(
    '/exercises/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        operationId: 'deleteExercise',
        summary: "Soft delete the authenticated coach's own custom exercise",
        description: 'Global (non-owned) exercises are immutable and fail with 403.',
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      await service.remove(coachId, request.params.id);

      return reply.status(204).send(null);
    },
  );
};
