import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authenticate, requireCoach } from '../../shared/auth/guard.js';
import { ForbiddenError } from '../../shared/http/errors.js';
import { createPlanTemplatesRepository } from '../plan-templates/repository.js';
import { createPlanTemplateService } from '../plan-templates/service.js';
import { createAssignmentsRepository } from './repository.js';
import {
  assignPlanBodySchema,
  assignedPlanSchema,
  assignmentIdParamsSchema,
  assignmentListResponseSchema,
  bulkAssignPlanBodySchema,
  bulkAssignResponseSchema,
  listAssignmentsQuerySchema,
  planTemplateIdParamsSchema,
  updateAssignmentBodySchema,
} from './schema.js';
import { createAssignmentsService } from './service.js';

export const assignmentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const planTemplates = createPlanTemplateService({
    db: app.db,
    repository: createPlanTemplatesRepository(),
  });

  const service = createAssignmentsService({
    db: app.db,
    repository: createAssignmentsRepository(),
    planTemplates,
  });

  app.post(
    '/plan-templates/:id/assign',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['assignments'],
        summary: 'Assign a plan template to a single athlete',
        security: [{ bearerAuth: [] }],
        params: planTemplateIdParamsSchema,
        body: assignPlanBodySchema,
        response: { 201: assignedPlanSchema },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const assignment = await service.assign(coachId, request.params.id, request.body);

      return reply.status(201).send(assignment);
    },
  );

  app.post(
    '/plan-templates/:id/bulk-assign',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['assignments'],
        summary: 'Assign a plan template to many athletes in one transaction',
        security: [{ bearerAuth: [] }],
        params: planTemplateIdParamsSchema,
        body: bulkAssignPlanBodySchema,
        response: { 201: bulkAssignResponseSchema },
      },
    },
    async (request, reply) => {
      const coachId = requireCoach(request);
      const items = await service.bulkAssign(coachId, request.params.id, request.body);

      return reply.status(201).send({ items });
    },
  );

  app.get(
    '/assignments',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['assignments'],
        summary: "List the caller's assignments (coach view of their athletes, athlete view of their own)",
        security: [{ bearerAuth: [] }],
        querystring: listAssignmentsQuerySchema,
        response: { 200: assignmentListResponseSchema },
      },
    },
    async (request) => {
      const { coachId, athleteId } = request.user;

      if (coachId) {
        return service.listForCoach(coachId, request.query);
      }

      if (athleteId) {
        return service.listForAthlete(athleteId, request.query);
      }

      throw new ForbiddenError();
    },
  );

  app.get(
    '/assignments/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['assignments'],
        summary: 'Get a single assignment (coach or the owning athlete)',
        security: [{ bearerAuth: [] }],
        params: assignmentIdParamsSchema,
        response: { 200: assignedPlanSchema },
      },
    },
    async (request) => {
      const { coachId, athleteId } = request.user;

      if (coachId) {
        return service.getByIdForCoach(coachId, request.params.id);
      }

      if (athleteId) {
        return service.getByIdForAthlete(athleteId, request.params.id);
      }

      throw new ForbiddenError();
    },
  );

  app.patch(
    '/assignments/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['assignments'],
        summary: 'Update an assignment (status, notes, week visibility/config)',
        security: [{ bearerAuth: [] }],
        params: assignmentIdParamsSchema,
        body: updateAssignmentBodySchema,
        response: { 200: assignedPlanSchema },
      },
    },
    async (request) => {
      const coachId = requireCoach(request);

      return service.update(coachId, request.params.id, request.body);
    },
  );

  app.delete(
    '/assignments/:id',
    {
      onRequest: [authenticate],
      schema: {
        tags: ['assignments'],
        summary: 'Soft delete an assignment',
        security: [{ bearerAuth: [] }],
        params: assignmentIdParamsSchema,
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
