import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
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

/**
 * A demo link belongs to whoever created it: two coaches can attach the same
 * platform video to the same exercise with their own note and their own primary.
 * coachId null is the platform's own link, which no coach can touch.
 */
export const exerciseDemos = pgTable(
  'exercise_demos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'restrict' }),
    videoId: uuid('video_id')
      .notNull()
      .references(() => videos.id, { onDelete: 'restrict' }),
    coachId: uuid('coach_id').references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    isPrimary: boolean('is_primary').notNull().default(false),
    coachNote: text('coach_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('exercise_demos_unique').on(table.exerciseId, table.videoId, table.coachId),
    index('exercise_demos_video_idx').on(table.videoId),
    index('exercise_demos_owner_idx').on(table.exerciseId, table.coachId),
  ],
);
