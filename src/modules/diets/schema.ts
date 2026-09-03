import { z } from 'zod';

const MAX_CONTENT_LENGTH = 20_000;

export const dietTemplateSchema = z.object({
  id: z.uuid(),
  coachId: z.uuid(),
  name: z.string(),
  content: z.string(),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const createDietTemplateBodySchema = z.object({
  name: z.string().min(2).max(120),
  content: z.string().max(MAX_CONTENT_LENGTH).default(''),
});

export const updateDietTemplateBodySchema = z.object({
  name: z.string().min(2).max(120).optional(),
  content: z.string().max(MAX_CONTENT_LENGTH).optional(),
});

export const listDietTemplatesQuerySchema = z.object({
  search: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const dietTemplateIdParamsSchema = z.object({
  id: z.uuid(),
});

export const dietTemplateListResponseSchema = z.object({
  items: z.array(dietTemplateSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const assignedDietSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  coachId: z.uuid(),
  templateId: z.uuid().nullable(),
  name: z.string(),
  content: z.string(),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const assignDietBodySchema = z.object({
  athleteId: z.uuid(),
});

export const bulkAssignDietBodySchema = z.object({
  athleteIds: z.array(z.uuid()).min(1),
});

export const bulkAssignDietResponseSchema = z.object({
  items: z.array(assignedDietSchema),
});

export const athleteIdParamsSchema = z.object({
  id: z.uuid(),
});

export type CreateDietTemplateBody = z.infer<typeof createDietTemplateBodySchema>;
export type UpdateDietTemplateBody = z.infer<typeof updateDietTemplateBodySchema>;
export type ListDietTemplatesQuery = z.infer<typeof listDietTemplatesQuerySchema>;
export type DietTemplateView = z.infer<typeof dietTemplateSchema>;
export type AssignDietBody = z.infer<typeof assignDietBodySchema>;
export type BulkAssignDietBody = z.infer<typeof bulkAssignDietBodySchema>;
export type AssignedDietView = z.infer<typeof assignedDietSchema>;
