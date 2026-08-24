import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { performerGenderEnum, videoSourceEnum, videoStatusEnum } from './enums.js';
import { exercises } from './exercises.js';
import { coachProfiles, users } from './identity.js';

export const videos = pgTable(
  'videos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id').references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    source: videoSourceEnum('source').notNull(),
    title: text('title').notNull(),
    status: videoStatusEnum('status').notNull().default('pending'),
    errorReason: text('error_reason'),
    youtubeVideoId: text('youtube_video_id'),
    storageKey: text('storage_key'),
    mimeType: text('mime_type'),
    sizeBytes: integer('size_bytes'),
    durationSeconds: integer('duration_seconds'),
    thumbnailUrl: text('thumbnail_url'),
    hlsUrl: text('hls_url'),
    gifUrl: text('gif_url'),
    performerGender: performerGenderEnum('performer_gender').notNull().default('all'),
    verifiedBy: uuid('verified_by').references(() => users.id, { onDelete: 'restrict' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('videos_coach_idx').on(table.coachId),
    index('videos_status_idx').on(table.status),
  ],
);

export const exerciseDemos = pgTable(
  'exercise_demos',
  {
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'restrict' }),
    videoId: uuid('video_id')
      .notNull()
      .references(() => videos.id, { onDelete: 'restrict' }),
    isPrimary: boolean('is_primary').notNull().default(false),
    coachNote: text('coach_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.videoId] }),
    index('exercise_demos_video_idx').on(table.videoId),
  ],
);
