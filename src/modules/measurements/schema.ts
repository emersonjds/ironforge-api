import { z } from 'zod';
import { photoAngleSchema, photoUploadStatusSchema } from '../../shared/domain/enums.js';

const MAX_NOTES_LENGTH = 2000;
const MAX_PHOTO_UPLOAD_BYTES = 15 * 1024 * 1024;

const circumferenceCmSchema = z.number().positive().max(300);

export const athleteIdParamsSchema = z.object({ id: z.uuid() });
export const measurementIdParamsSchema = z.object({ id: z.uuid() });
export const photoIdParamsSchema = z.object({ id: z.uuid() });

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

export const createPhotoUploadBodySchema = z.object({
  angle: photoAngleSchema,
  takenAt: z.coerce.date(),
  contentType: z.string().regex(/^image\/(jpeg|png|webp)$/i, 'Only jpeg, png or webp images are accepted.'),
  sizeBytes: z.number().int().positive().max(MAX_PHOTO_UPLOAD_BYTES),
});

export const photoUploadTicketSchema = z.object({
  photoId: z.uuid(),
  uploadUrl: z.url(),
  expiresAt: z.date(),
});

export const photoSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  measurementId: z.uuid().nullable(),
  angle: photoAngleSchema,
  status: photoUploadStatusSchema,
  takenAt: z.date(),
  url: z.url().nullable(),
  createdAt: z.date(),
});

export type CreateMeasurementBody = z.infer<typeof createMeasurementBodySchema>;
export type UpdateMeasurementBody = z.infer<typeof updateMeasurementBodySchema>;
export type CreatePhotoUploadBody = z.infer<typeof createPhotoUploadBodySchema>;
