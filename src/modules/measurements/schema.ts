import { z } from 'zod';

const MAX_NOTES_LENGTH = 2000;

const circumferenceCmSchema = z.number().positive().max(300);

export const athleteIdParamsSchema = z.object({ id: z.uuid() });
export const measurementIdParamsSchema = z.object({ id: z.uuid() });

export const createMeasurementBodySchema = z.object({
  measuredAt: z.coerce.date(),
  weightKg: z.number().positive().max(500).optional(),
  bodyFatPercent: z.number().min(0).max(100).optional(),
  chestCm: circumferenceCmSchema.optional(),
  waistCm: circumferenceCmSchema.optional(),
  hipCm: circumferenceCmSchema.optional(),
  rightArmCm: circumferenceCmSchema.optional(),
  leftArmCm: circumferenceCmSchema.optional(),
  rightThighCm: circumferenceCmSchema.optional(),
  leftThighCm: circumferenceCmSchema.optional(),
  calfCm: circumferenceCmSchema.optional(),
  notes: z.string().max(MAX_NOTES_LENGTH).optional(),
});

export const updateMeasurementBodySchema = createMeasurementBodySchema.partial();

export const measurementSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  recordedBy: z.uuid(),
  measuredAt: z.date(),
  weightKg: z.number().nullable(),
  bodyFatPercent: z.number().nullable(),
  chestCm: z.number().nullable(),
  waistCm: z.number().nullable(),
  hipCm: z.number().nullable(),
  rightArmCm: z.number().nullable(),
  leftArmCm: z.number().nullable(),
  rightThighCm: z.number().nullable(),
  leftThighCm: z.number().nullable(),
  calfCm: z.number().nullable(),
  notes: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type CreateMeasurementBody = z.infer<typeof createMeasurementBodySchema>;
export type UpdateMeasurementBody = z.infer<typeof updateMeasurementBodySchema>;
