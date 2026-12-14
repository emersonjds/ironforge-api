import { z } from 'zod';
import { performerGenderSchema, videoSourceSchema, videoStatusSchema } from '../../shared/domain/enums.js';

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export const videoSchema = z.object({
  id: z.uuid(),
  coachId: z.uuid().nullable(),
  source: videoSourceSchema,
  title: z.string(),
  status: videoStatusSchema,
  errorReason: z.string().nullable(),
  youtubeVideoId: z.string().nullable(),
  durationSeconds: z.number().int().nullable(),
  thumbnailUrl: z.string().nullable(),
  performerGender: performerGenderSchema,
  verifiedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const playbackSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('youtube'),
    youtubeVideoId: z.string(),
    watchUrl: z.url(),
    embedUrl: z.url(),
    thumbnailUrl: z.url(),
  }),
  z.object({
    kind: z.literal('file'),
    url: z.url(),
    expiresAt: z.date(),
    thumbnailUrl: z.string().nullable(),
  }),
  z.object({ kind: z.literal('unavailable'), reason: z.string() }),
]);

export const videoWithPlaybackSchema = videoSchema.extend({ playback: playbackSchema });

export const createUploadBodySchema = z.object({
  title: z.string().min(2).max(140),
  contentType: z
    .string()
    .max(100)
    .regex(/^video\/[a-z0-9.+-]+$/i, 'Only video content types are accepted.'),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  performerGender: performerGenderSchema.default('all'),
});

export const uploadTicketSchema = z.object({
  videoId: z.uuid(),
  uploadUrl: z.url(),
  storageKey: z.string(),
  expiresAt: z.date(),
});

export const createYoutubeBodySchema = z.object({
  url: z.string().min(11).max(2048),
  title: z.string().min(2).max(140),
  performerGender: performerGenderSchema.default('all'),
});

export const updateVideoBodySchema = z
  .object({
    title: z.string().min(2).max(140),
    performerGender: performerGenderSchema,
    verified: z.boolean(),
  })
  .partial();

export const listVideosQuerySchema = z.object({
  status: videoStatusSchema.optional(),
  source: videoSourceSchema.optional(),
  owner: z.enum(['mine', 'catalog']).optional(),
  performerGender: performerGenderSchema.optional(),
  search: z.string().min(1).max(80).optional(),
  linkedToExerciseId: z.uuid().optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const videoListResponseSchema = z.object({
  items: z.array(videoSchema),
  total: z.number().int().min(0),
});

export const videoIdParamsSchema = z.object({ id: z.uuid() });
export const exerciseIdParamsSchema = z.object({ id: z.uuid() });
export const demoParamsSchema = z.object({ id: z.uuid(), videoId: z.uuid() });

export const linkDemoBodySchema = z.object({
  videoId: z.uuid(),
  isPrimary: z.boolean().default(false),
  coachNote: z.string().max(280).nullable().default(null),
});

export const updateDemoBodySchema = z
  .object({ isPrimary: z.boolean(), coachNote: z.string().max(280).nullable() })
  .partial();

export const demoCoachSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
});

export const demoSchema = z.object({
  exerciseId: z.uuid(),
  videoId: z.uuid(),
  isPrimary: z.boolean(),
  coachNote: z.string().nullable(),
  title: z.string(),
  source: videoSourceSchema,
  performerGender: performerGenderSchema,
  ownedByCoach: z.boolean(),
  coach: demoCoachSchema.nullable(),
  playback: playbackSchema,
});

export const demoListQuerySchema = z.object({
  performerGender: performerGenderSchema.optional(),
});

export type CreateUploadBody = z.infer<typeof createUploadBodySchema>;
export type CreateYoutubeBody = z.infer<typeof createYoutubeBodySchema>;
export type UpdateVideoBody = z.infer<typeof updateVideoBodySchema>;
export type ListVideosQuery = z.infer<typeof listVideosQuerySchema>;
export type LinkDemoBody = z.infer<typeof linkDemoBodySchema>;
export type UpdateDemoBody = z.infer<typeof updateDemoBodySchema>;
export type Playback = z.infer<typeof playbackSchema>;
