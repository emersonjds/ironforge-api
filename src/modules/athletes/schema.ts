import { z } from 'zod';
import {
  athleteGenderSchema,
  experienceSchema,
  goalSchema,
  pixKeyTypeSchema,
  relationStatusSchema,
  unitSystemSchema,
  videoPerformerPrefSchema,
} from '../../shared/domain/enums.js';
import { phoneSchema } from '../../shared/domain/phone.js';

export const athleteListQuerySchema = z.object({
  status: z
    .union([relationStatusSchema, z.array(relationStatusSchema)])
    .transform((status) => [status].flat())
    .optional(),
  goal: goalSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const athleteSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  status: relationStatusSchema,
  goal: goalSchema,
  experienceLevel: experienceSchema,
  unitSystem: unitSystemSchema,
  bodyweightKg: z.number().nullable(),
  restrictions: z.array(z.string()),
  phone: z.string().nullable(),
  startedAt: z.date(),
  terminatedAt: z.date().nullable(),
});

export const athleteListResponseSchema = z.object({
  items: z.array(athleteSchema),
  total: z.number().int(),
});

export const athleteParamsSchema = z.object({ id: z.uuid() });

export const updateAthleteBodySchema = z.object({
  goal: goalSchema.optional(),
  experienceLevel: experienceSchema.optional(),
  unitSystem: unitSystemSchema.optional(),
  bodyweightKg: z.number().positive().max(500).nullable().optional(),
  restrictions: z.array(z.string()).optional(),
  phone: phoneSchema.nullable().optional(),
});

export const createInviteBodySchema = z.object({
  email: z.email().optional(),
  phone: phoneSchema.optional(),
});

export const inviteResponseSchema = z.object({
  id: z.uuid(),
  token: z.string(),
  deepLink: z.string(),
  email: z.email().nullable(),
  expiresAt: z.date(),
  phone: z.string().nullable(),
});

export const pendingInviteSchema = z.object({
  id: z.uuid(),
  email: z.email().nullable(),
  expiresAt: z.date(),
  phone: z.string().nullable(),
  createdAt: z.date(),
});

export const inviteParamsSchema = z.object({ id: z.uuid() });

export const athleteMeSchema = z.object({
  goal: goalSchema,
  experienceLevel: experienceSchema,
  unitSystem: unitSystemSchema,
  gender: athleteGenderSchema.nullable(),
  videoPerformerPref: videoPerformerPrefSchema,
  onboardingCompleted: z.boolean(),
});

export const updateAthleteMeBodySchema = z.object({
  gender: athleteGenderSchema.optional(),
  videoPerformerPref: videoPerformerPrefSchema.optional(),
});

export const coachPaymentSchema = z.object({
  coachDisplayName: z.string(),
  pixKey: z.string().nullable(),
  pixKeyType: pixKeyTypeSchema.nullable(),
  monthlyPriceCents: z.number().int().nonnegative().nullable(),
  paymentNotes: z.string().nullable(),
});

export type AthleteListQuery = z.infer<typeof athleteListQuerySchema>;
export type UpdateAthleteBody = z.infer<typeof updateAthleteBodySchema>;
export type CreateInviteBody = z.infer<typeof createInviteBodySchema>;
export type AthleteView = z.infer<typeof athleteSchema>;
export type CoachPaymentView = z.infer<typeof coachPaymentSchema>;
export type AthleteMeView = z.infer<typeof athleteMeSchema>;
export type UpdateAthleteMeBody = z.infer<typeof updateAthleteMeBodySchema>;
