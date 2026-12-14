import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { errorResponses } from '../../shared/http/openapi.js';
import { createStorage } from '../../shared/storage/s3.js';
import { createAthleteRepository } from '../athletes/repository.js';
import { createAthleteService } from '../athletes/service.js';
import { createVideosRepository } from './repository.js';
import {
  createUploadBodySchema,
  createYoutubeBodySchema,
  demoListQuerySchema,
  demoParamsSchema,
  demoSchema,
  exerciseIdParamsSchema,
  linkDemoBodySchema,
  listVideosQuerySchema,
  updateDemoBodySchema,
  updateVideoBodySchema,
  uploadTicketSchema,
  videoIdParamsSchema,
  videoListResponseSchema,
  videoSchema,
  videoWithPlaybackSchema,
} from './schema.js';
import { createVideosService } from './service.js';

export const videosRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createVideosService({
    db: app.db,
    repository: createVideosRepository(),
    storage: createStorage(app.env),
    athletes: createAthleteService({ db: app.db, repository: createAthleteRepository() }),
    ...(app.env.NODE_ENV === 'test'
      ? { checkYoutube: async () => ({ embeddable: true as const, title: '' }) }
      : {}),
  });

  app.get(
    '/videos',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'listVideos',
        summary: 'List the coach library plus the platform catalog',
        security: [{ bearerAuth: [] }],
        querystring: listVideosQuerySchema,
        response: { 200: videoListResponseSchema, ...errorResponses(401, 403) },
      },
    },
    async (request) => service.list(requireCoach(request), request.query),
  );

  app.get(
    '/videos/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'getVideo',
        summary: 'Get one video with a resolved playback target',
        security: [{ bearerAuth: [] }],
        params: videoIdParamsSchema,
        response: { 200: videoWithPlaybackSchema, ...errorResponses(401, 403, 404) },
      },
    },
    async (request) => service.getById(requireCoach(request), request.params.id),
  );

  app.post(
    '/videos/uploads',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'createVideoUpload',
        summary: 'Reserve a video and get a pre-signed URL to upload the file directly',
        description:
          'The binary never passes through the API. Send the file with PUT to uploadUrl using the same Content-Type, then call POST /videos/{id}/complete.',
        security: [{ bearerAuth: [] }],
        body: createUploadBodySchema,
        response: { 201: uploadTicketSchema, ...errorResponses(400, 401, 403, 422, 503) },
      },
    },
    async (request, reply) => {
      const ticket = await service.createUpload(requireCoach(request), request.body);

      return reply.status(201).send(ticket);
    },
  );

  app.post(
    '/videos/:id/complete',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'completeVideoUpload',
        summary: 'Confirm the uploaded object exists and mark the video ready',
        security: [{ bearerAuth: [] }],
        params: videoIdParamsSchema,
        response: { 200: videoWithPlaybackSchema, ...errorResponses(400, 401, 403, 404, 409, 503) },
      },
    },
    async (request) => service.completeUpload(requireCoach(request), request.params.id),
  );

  app.post(
    '/videos/youtube',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'createYoutubeVideo',
        summary: 'Add a YouTube video to the library',
        description: 'Accepts watch, youtu.be, embed and shorts URLs, or a bare 11-character id.',
        security: [{ bearerAuth: [] }],
        body: createYoutubeBodySchema,
        response: { 201: videoWithPlaybackSchema, ...errorResponses(400, 401, 403, 422) },
      },
    },
    async (request, reply) => {
      const video = await service.createFromYoutube(requireCoach(request), request.body);

      return reply.status(201).send(video);
    },
  );

  app.patch(
    '/videos/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'updateVideo',
        summary: 'Update title, performer or verification of an own video',
        security: [{ bearerAuth: [] }],
        params: videoIdParamsSchema,
        body: updateVideoBodySchema,
        response: { 200: videoSchema, ...errorResponses(401, 403, 404, 422) },
      },
    },
    async (request) => service.update(requireCoach(request), request.params.id, request.body),
  );

  app.delete(
    '/videos/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'deleteVideo',
        summary: 'Soft delete an own video and unlink its demos',
        security: [{ bearerAuth: [] }],
        params: videoIdParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      await service.remove(requireCoach(request), request.params.id);

      return reply.status(204).send(null);
    },
  );

  app.get(
    '/exercises/:id/demos',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'listExerciseDemos',
        summary: 'Playable demos for an exercise, coach demos before platform ones',
        description:
          'Serves both roles. An athlete receives their own coach demos first, then the platform catalog.',
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        querystring: demoListQuerySchema,
        response: { 200: z.array(demoSchema), ...errorResponses(401, 404) },
      },
    },
    async (request) => service.listDemos(request.user, request.params.id, request.query.performerGender),
  );

  app.post(
    '/exercises/:id/demos',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'linkExerciseDemo',
        summary: 'Link a video to an exercise as a demo',
        description: 'Promoting a demo to primary demotes the previous primary in the same transaction.',
        security: [{ bearerAuth: [] }],
        params: exerciseIdParamsSchema,
        body: linkDemoBodySchema,
        response: {
          201: demoSchema.pick({ exerciseId: true, videoId: true, isPrimary: true, coachNote: true }),
          ...errorResponses(401, 403, 404, 422),
        },
      },
    },
    async (request, reply) => {
      const demo = await service.linkDemo(requireCoach(request), request.params.id, request.body);

      return reply.status(201).send(demo);
    },
  );

  app.patch(
    '/exercises/:id/demos/:videoId',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'updateExerciseDemo',
        summary: 'Update a demo link',
        security: [{ bearerAuth: [] }],
        params: demoParamsSchema,
        body: updateDemoBodySchema,
        response: {
          200: demoSchema.pick({ exerciseId: true, videoId: true, isPrimary: true, coachNote: true }),
          ...errorResponses(401, 403, 404, 422),
        },
      },
    },
    async (request) =>
      service.updateDemo(requireCoach(request), request.params.id, request.params.videoId, request.body),
  );

  app.delete(
    '/exercises/:id/demos/:videoId',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['videos'],
        operationId: 'unlinkExerciseDemo',
        summary: 'Unlink a demo from an exercise',
        security: [{ bearerAuth: [] }],
        params: demoParamsSchema,
        response: { 204: z.null(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      await service.unlinkDemo(requireCoach(request), request.params.id, request.params.videoId);

      return reply.status(204).send(null);
    },
  );
};
