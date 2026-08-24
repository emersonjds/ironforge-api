import { z } from 'zod';
import { assignedPlanStatusSchema, weekVisibilitySchema } from '../../shared/domain/enums.js';
import { planDaySchema, weekConfigSchema } from '../../shared/domain/plan.js';

export const assignedPlanSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  coachId: z.uuid().nullable(),
  templateId: z.uuid().nullable(),
  name: z.string(),
  weeks: z.number().int(),
  startDate: z.string(),
  status: assignedPlanStatusSchema,
  days: z.array(planDaySchema),
  weekConfigs: z.array(weekConfigSchema),
  weekVisibility: weekVisibilitySchema,
  coachNotes: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const planTemplateIdParamsSchema = z.object({
  id: z.uuid(),
});

export const assignmentIdParamsSchema = z.object({
  id: z.uuid(),
});

export const assignPlanBodySchema = z.object({
  athleteId: z.uuid(),
  startDate: z.iso.date(),
  coachNotes: z.string().max(2000).nullable().optional(),
  weekConfigs: z.array(weekConfigSchema).optional(),
});

export const bulkAssignPlanBodySchema = z.object({
  athleteIds: z.array(z.uuid()).min(1),
  startDate: z.iso.date(),
  coachNotes: z.string().max(2000).nullable().optional(),
  weekConfigs: z.array(weekConfigSchema).optional(),
});

export const listAssignmentsQuerySchema = z.object({
  athleteId: z.uuid().optional(),
  status: assignedPlanStatusSchema.optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const updateAssignmentBodySchema = z.object({
  status: assignedPlanStatusSchema.optional(),
  coachNotes: z.string().max(2000).nullable().optional(),
  weekVisibility: weekVisibilitySchema.optional(),
  weekConfigs: z.array(weekConfigSchema).optional(),
  days: z.unknown().optional(),
});

export const assignmentListResponseSchema = z.object({
  items: z.array(assignedPlanSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const bulkAssignResponseSchema = z.object({
  items: z.array(assignedPlanSchema),
});

export type AssignPlanBody = z.infer<typeof assignPlanBodySchema>;
export type BulkAssignPlanBody = z.infer<typeof bulkAssignPlanBodySchema>;
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
export type UpdateAssignmentBody = z.infer<typeof updateAssignmentBodySchema>;
export type AssignedPlanView = z.infer<typeof assignedPlanSchema>;
