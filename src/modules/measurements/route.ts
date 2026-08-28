import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireAthlete, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createStorage } from '../../shared/storage/s3.js';
import { createMeasurementsRepository } from './repository.js';
import {
  athleteIdParamsSchema,
  createMeasurementBodySchema,
  createPhotoUploadBodySchema,
  measurementIdParamsSchema,
  measurementSchema,
  photoIdParamsSchema,
  photoSchema,
  photoUploadTicketSchema,
  updateMeasurementBodySchema,
} from './schema.js';
import { createMeasurementsService } from './service.js';

export const measurementsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createMeasurementsService({
    repository: createMeasurementsRepository(app.db),
    db: app.db,
    storage: createStorage(app.env),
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

  app.post(
    '/measurements/:id/photos/uploads',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'createProgressPhotoUpload',
        summary: 'Reserve a progress photo and get a pre-signed URL to upload it directly',
        description:
          'The binary never passes through the API. Send the file with PUT to uploadUrl using the same Content-Type, then call POST /photos/{id}/complete.',
        security: [{ bearerAuth: [] }],
        params: measurementIdParamsSchema,
        body: createPhotoUploadBodySchema,
        response: { 201: photoUploadTicketSchema, ...errorResponses(401, 403, 404, 422, 503) },
      },
    },
    async (request, reply) => {
      const ticket = await service.createPhotoUpload(
        requireCoach(request),
        request.params.id,
        request.body,
      );

      return reply.status(201).send(ticket);
    },
  );

  app.post(
    '/photos/:id/complete',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'completeProgressPhotoUpload',
        summary: 'Confirm the uploaded object exists and mark the photo ready',
        security: [{ bearerAuth: [] }],
        params: photoIdParamsSchema,
        response: { 200: photoSchema, ...errorResponses(401, 403, 404, 409, 503) },
      },
    },
    async (request) => service.completePhotoUpload(requireCoach(request), request.params.id),
  );

  app.get(
    '/measurements/:id/photos',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'listMeasurementPhotos',
        summary: 'List the progress photos of a measurement, each with a short-lived read URL',
        description:
          'Read URLs are signed on every call and expire in 5 minutes. Ask again instead of caching them.',
        security: [{ bearerAuth: [] }],
        params: measurementIdParamsSchema,
        response: { 200: z.array(photoSchema), ...errorResponses(401, 404) },
      },
    },
    async (request) => service.listPhotos(request.user, request.params.id),
  );

  app.get(
    '/photos/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['athletes'],
        operationId: 'getProgressPhoto',
        summary: 'Get a progress photo with a pre-signed, short-lived read URL',
        security: [{ bearerAuth: [] }],
        params: photoIdParamsSchema,
        response: { 200: photoSchema, ...errorResponses(401, 404) },
      },
    },
    async (request) => service.getPhoto(request.user, request.params.id),
  );
};
