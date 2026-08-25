import { z } from 'zod';

export const planExerciseSchema = z.object({
  id: z.uuid(),
  exerciseId: z.uuid(),
  order: z.number().int().min(0),
  targetSets: z.number().int().min(1),
  repRangeMin: z.number().int().min(1),
  repRangeMax: z.number().int().min(1),
  restSeconds: z.number().int().min(0),
  targetRir: z.number().int().min(0).max(10),
  isSupersetWith: z.uuid().nullable().default(null),
  coachNote: z.string().max(500).nullable().default(null),
});

export const planDaySchema = z.object({
  id: z.uuid(),
  slotLabel: z.string().min(1),
  slotIndex: z.number().int().min(0),
  name: z.string().min(1),
  targetDaysOfWeek: z.array(z.number().int().min(0).max(6)).default([]),
  exercises: z.array(planExerciseSchema).default([]),
});

export const weekConfigSchema = z.object({
  weekNumber: z.number().int().min(1),
  volumeMultiplier: z.number().min(0.5).max(1.5).default(1),
  rir: z.number().int().min(0).max(10).nullable().default(null),
  intensityNote: z.string().nullable().default(null),
});

export type PlanExercise = z.infer<typeof planExerciseSchema>;
export type PlanDay = z.infer<typeof planDaySchema>;
export type WeekConfig = z.infer<typeof weekConfigSchema>;
