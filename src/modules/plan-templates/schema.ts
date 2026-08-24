import { z } from 'zod';
import { experienceSchema, goalSchema } from '../../shared/domain/enums.js';
import { planDaySchema, planExerciseSchema } from '../../shared/domain/plan.js';

export const planExerciseInputSchema = planExerciseSchema.omit({ id: true });

export const planDayInputSchema = planDaySchema.omit({ id: true }).extend({
  exercises: z.array(planExerciseInputSchema).default([]),
});

export const planTemplateSchema = z.object({
  id: z.uuid(),
  coachId: z.uuid(),
  name: z.string(),
  weeks: z.number().int(),
  targetLevel: experienceSchema,
  targetGoal: goalSchema,
  description: z.string().nullable(),
  days: z.array(planDaySchema),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const createPlanTemplateBodySchema = z.object({
  name: z.string().min(2).max(120),
  weeks: z.number().int().min(1).max(52),
  targetLevel: experienceSchema.default('intermediate'),
  targetGoal: goalSchema.default('hypertrophy'),
  description: z.string().max(2000).nullable().optional(),
  days: z.array(planDayInputSchema).default([]),
});

export const updatePlanTemplateBodySchema = z.object({
  name: z.string().min(2).max(120).optional(),
  weeks: z.number().int().min(1).max(52).optional(),
  targetLevel: experienceSchema.optional(),
  targetGoal: goalSchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  days: z.array(planDayInputSchema).optional(),
});

export const listPlanTemplatesQuerySchema = z.object({
  targetLevel: experienceSchema.optional(),
  targetGoal: goalSchema.optional(),
  search: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const planTemplateIdParamsSchema = z.object({
  id: z.uuid(),
});

export const planTemplateListResponseSchema = z.object({
  items: z.array(planTemplateSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export type PlanDayInput = z.infer<typeof planDayInputSchema>;
export type CreatePlanTemplateBody = z.infer<typeof createPlanTemplateBodySchema>;
export type UpdatePlanTemplateBody = z.infer<typeof updatePlanTemplateBodySchema>;
export type ListPlanTemplatesQuery = z.infer<typeof listPlanTemplatesQuerySchema>;
export type PlanTemplateView = z.infer<typeof planTemplateSchema>;
