import { z } from 'zod';
import {
  equipmentSchema,
  experienceSchema,
  movementPatternSchema,
  muscleEmphasisSchema,
  muscleSchema,
} from '../../shared/domain/enums.js';

export const exerciseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  primaryMuscle: muscleSchema,
  secondaryMuscles: z.array(muscleSchema),
  equipment: equipmentSchema,
  movementPattern: movementPatternSchema,
  isUnilateral: z.boolean(),
  baseExerciseId: z.uuid().nullable(),
  variationType: z.string().nullable(),
  equipmentDetail: z.string().nullable(),
  muscleEmphasis: muscleEmphasisSchema.nullable(),
  difficultyLevel: experienceSchema,
  requiresSpotter: z.boolean(),
  riskFlags: z.array(z.string()),
  instructions: z.string().nullable(),
  ownerCoachId: z.uuid().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const listExercisesQuerySchema = z.object({
  primaryMuscle: muscleSchema.optional(),
  equipment: equipmentSchema.optional(),
  movementPattern: movementPatternSchema.optional(),
  difficultyLevel: experienceSchema.optional(),
  baseExerciseId: z.uuid().optional(),
  owner: z.enum(['mine', 'catalog']).optional(),
  search: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const exerciseIdParamsSchema = z.object({
  id: z.uuid(),
});

export const createExerciseBodySchema = z.object({
  name: z.string().min(2).max(120),
  primaryMuscle: muscleSchema,
  secondaryMuscles: z.array(muscleSchema).default([]),
  equipment: equipmentSchema,
  movementPattern: movementPatternSchema,
  isUnilateral: z.boolean().default(false),
  baseExerciseId: z.uuid().nullable().optional(),
  variationType: z.string().max(80).nullable().optional(),
  equipmentDetail: z.string().max(120).nullable().optional(),
  muscleEmphasis: muscleEmphasisSchema.nullable().optional(),
  difficultyLevel: experienceSchema.default('intermediate'),
  requiresSpotter: z.boolean().default(false),
  riskFlags: z.array(z.string()).default([]),
  instructions: z.string().max(2000).nullable().optional(),
});

export const updateExerciseBodySchema = createExerciseBodySchema.partial();

export const exerciseListItemSchema = exerciseSchema.extend({
  variationCount: z.number().int(),
  baseName: z.string().nullable(),
});

export const exerciseListResponseSchema = z.object({
  items: z.array(exerciseListItemSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export type ListExercisesQuery = z.infer<typeof listExercisesQuerySchema>;
export type CreateExerciseBody = z.infer<typeof createExerciseBodySchema>;
export type UpdateExerciseBody = z.infer<typeof updateExerciseBodySchema>;
export type ExerciseView = z.infer<typeof exerciseSchema>;
