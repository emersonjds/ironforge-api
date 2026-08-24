import { z } from 'zod';
import { muscleSchema } from '../../shared/domain/enums.js';

export const coachProfileSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  slug: z.string(),
  bio: z.string().nullable(),
  cref: z.string().nullable(),
  specialties: z.array(muscleSchema),
  maxAthletes: z.number().int().positive().nullable(),
  activeAthleteCount: z.number().int().nonnegative(),
  createdAt: z.date(),
});

export const updateCoachBodySchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  bio: z.string().max(2000).nullable().optional(),
  cref: z.string().max(40).nullable().optional(),
  specialties: z.array(muscleSchema).optional(),
  maxAthletes: z.number().int().positive().nullable().optional(),
  slug: z
    .string()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9-]+$/, 'Slug accepts lowercase letters, numbers and hyphens only.')
    .optional(),
});

export const publicCoachSchema = z.object({
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  bio: z.string().nullable(),
  cref: z.string().nullable(),
  specialties: z.array(muscleSchema),
});

export const slugParamsSchema = z.object({ slug: z.string() });

export type UpdateCoachBody = z.infer<typeof updateCoachBodySchema>;
export type CoachProfileView = z.infer<typeof coachProfileSchema>;
export type PublicCoachView = z.infer<typeof publicCoachSchema>;
