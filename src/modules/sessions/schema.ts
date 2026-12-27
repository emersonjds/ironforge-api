import { z } from 'zod';
import { setTypeSchema } from '../../shared/domain/enums.js';

export const sessionSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  assignedPlanId: z.uuid().nullable(),
  planDayId: z.uuid().nullable(),
  startedAt: z.date(),
  endedAt: z.date().nullable(),
  bodyweightKg: z.number().nullable(),
  perceivedFatigue: z.number().int().nullable(),
  notes: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const setLogSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  exerciseId: z.uuid(),
  planExerciseId: z.uuid().nullable(),
  assignedPlanId: z.uuid().nullable(),
  setIndex: z.number().int(),
  type: setTypeSchema,
  weight: z.number(),
  reps: z.number().int(),
  rir: z.number().int().nullable(),
  restTakenSeconds: z.number().int().nullable(),
  completedAt: z.date(),
  notes: z.string().nullable(),
  editedAt: z.date().nullable(),
  originalWeight: z.number().nullable(),
  version: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const sessionDetailSchema = sessionSchema.extend({
  sets: z.array(setLogSchema),
});

export const sessionListItemSchema = sessionSchema.extend({
  setCount: z.number().int().min(0),
});

export const sessionListResponseSchema = z.object({
  items: z.array(sessionListItemSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const loadHistoryEntrySchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  exerciseId: z.uuid(),
  sessionId: z.uuid(),
  setLogId: z.uuid(),
  weight: z.number(),
  reps: z.number().int(),
  rir: z.number().int().nullable(),
  setType: setTypeSchema,
  performedAt: z.date(),
});

export const personalRecordSchema = z.object({
  exerciseId: z.uuid(),
  weight: z.number(),
  reps: z.number().int(),
  performedAt: z.date(),
});

export const sessionIdParamsSchema = z.object({
  id: z.uuid(),
});

export const setIdParamsSchema = z.object({
  id: z.uuid(),
});

export const startSessionBodySchema = z.object({
  assignedPlanId: z.uuid().optional(),
  planDayId: z.uuid().optional(),
  startedAt: z.coerce.date(),
  bodyweightKg: z.number().positive().optional(),
});

export const updateSessionBodySchema = z.object({
  endedAt: z.coerce.date().optional(),
  perceivedFatigue: z.number().int().min(0).max(10).optional(),
  notes: z.string().max(2000).optional(),
  bodyweightKg: z.number().positive().optional(),
});

const setWeightSchema = z.number().min(0).max(9999.99);

export const logSetBodySchema = z.object({
  id: z.uuid().optional(),
  exerciseId: z.uuid(),
  setIndex: z.number().int().min(0),
  type: setTypeSchema.default('working'),
  weight: setWeightSchema,
  reps: z.number().int().positive(),
  rir: z.number().int().min(0).max(10).optional(),
  restTakenSeconds: z.number().int().min(0).optional(),
  completedAt: z.coerce.date(),
  notes: z.string().max(1000).optional(),
  planExerciseId: z.uuid().optional(),
  assignedPlanId: z.uuid().optional(),
});

export const updateSetBodySchema = z.object({
  weight: setWeightSchema.optional(),
  reps: z.number().int().positive().optional(),
  rir: z.number().int().min(0).max(10).optional(),
  restTakenSeconds: z.number().int().min(0).optional(),
  completedAt: z.coerce.date().optional(),
  notes: z.string().max(1000).optional(),
});

export const listSessionsQuerySchema = z.object({
  athleteId: z.uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const loadHistoryQuerySchema = z.object({
  exerciseId: z.uuid().optional(),
  athleteId: z.uuid().optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const personalRecordsQuerySchema = z.object({
  athleteId: z.uuid().optional(),
  exerciseId: z.uuid().optional(),
});

export const loadHistorySummaryQuerySchema = z.object({
  athleteId: z.uuid().optional(),
  weeks: z.coerce.number().int().positive().max(52).default(12),
});

export const loadHistoryWeekSchema = z.object({
  weekStart: z.date(),
  totalVolume: z.number(),
  maxWeight: z.number(),
});

export const loadHistorySummarySchema = z.object({
  weeks: z.array(loadHistoryWeekSchema),
});

export type SessionView = z.infer<typeof sessionSchema>;
export type SetLogView = z.infer<typeof setLogSchema>;
export type SessionDetailView = z.infer<typeof sessionDetailSchema>;
export type LoadHistoryEntryView = z.infer<typeof loadHistoryEntrySchema>;
export type PersonalRecordView = z.infer<typeof personalRecordSchema>;
export type LoadHistorySummaryView = z.infer<typeof loadHistorySummarySchema>;
export type StartSessionBody = z.infer<typeof startSessionBodySchema>;
export type UpdateSessionBody = z.infer<typeof updateSessionBodySchema>;
export type LogSetBody = z.infer<typeof logSetBodySchema>;
export type UpdateSetBody = z.infer<typeof updateSetBodySchema>;
export type ListSessionsQuery = z.infer<typeof listSessionsQuerySchema>;
export type LoadHistoryQuery = z.infer<typeof loadHistoryQuerySchema>;
export type PersonalRecordsQuery = z.infer<typeof personalRecordsQuerySchema>;
export type LoadHistorySummaryQuery = z.infer<typeof loadHistorySummaryQuerySchema>;
