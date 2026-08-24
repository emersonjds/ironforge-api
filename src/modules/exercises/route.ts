import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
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
    repository: createExercisesRepository(app.db),
  });

  app.get(
    '/exercises',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        summary: 'List exercises visible to the authenticated coach',
        security: [{ bearerAuth: [] }],
        querystring: listExercisesQuerySchema,
        response: { 200: exerciseListResponseSchema },
      },
    },
    async (request) => service.list(request.user.coachId ?? null, request.query),
  );

  app.get(
    '/exercises/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        summary: 'Get one exercise visible to the authenticated coach',
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        response: { 200: exerciseSchema },
      },
    },
    async (request) => service.getById(request.user.coachId ?? null, request.params.id),
  );

  app.post(
    '/exercises',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['exercises'],
        summary: 'Create a custom exercise owned by the authenticated coach',
        security: [{ bearerAuth: [] }],
        body: createExerciseBodySchema,
        response: { 201: exerciseSchema },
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
        summary: "Update the authenticated coach's own custom exercise",
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        body: updateExerciseBodySchema,
        response: { 200: exerciseSchema },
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
        summary: "Soft delete the authenticated coach's own custom exercise",
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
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
