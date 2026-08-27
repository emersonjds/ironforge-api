import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireAthlete, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createMeasurementsRepository } from './repository.js';
import {
  athleteIdParamsSchema,
  createMeasurementBodySchema,
  measurementIdParamsSchema,
  measurementSchema,
  updateMeasurementBodySchema,
} from './schema.js';
import { createMeasurementsService } from './service.js';

export const measurementsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createMeasurementsService({
    repository: createMeasurementsRepository(app.db),
    db: app.db,
  });

  app.post(
    '/athletes/:id/measurements',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'createMeasurement',
        summary: "Record a body measurement for the coach's athlete",
        security: [{ bearerAuth: [] }],
        params: athleteIdParamsSchema,
        body: createMeasurementBodySchema,
        response: { 201: measurementSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request, reply) => {
      const measurement = await service.create(requireCoach(request), request.params.id, request.body);

      return reply.status(201).send(measurement);
    },
  );

  app.get(
    '/athletes/:id/measurements',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'listAthleteMeasurements',
        summary: "List an athlete's measurement history, most recent first",
        security: [{ bearerAuth: [] }],
        params: athleteIdParamsSchema,
        response: { 200: z.array(measurementSchema), ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => service.list(requireCoach(request), request.params.id),
  );

  app.get(
    '/athletes/me/measurements',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'listOwnMeasurements',
        summary: "List the authenticated athlete's own measurement history",
        security: [{ bearerAuth: [] }],
        response: { 200: z.array(measurementSchema), ...errorResponses(401, 403) },
      },
    },
    async (request) => service.listOwn(requireAthlete(request)),
  );

  app.patch(
    '/measurements/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'updateMeasurement',
        summary: "Update a measurement of the coach's athlete",
        security: [{ bearerAuth: [] }],
        params: measurementIdParamsSchema,
        body: updateMeasurementBodySchema,
        response: { 200: measurementSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => service.update(requireCoach(request), request.params.id, request.body),
  );

  app.delete(
    '/measurements/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'deleteMeasurement',
        summary: "Delete a measurement of the coach's athlete",
        security: [{ bearerAuth: [] }],
        params: measurementIdParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      await service.remove(requireCoach(request), request.params.id);

      return reply.status(204).send(null);
    },
  );
};
