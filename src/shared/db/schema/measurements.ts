import { index, integer, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { photoAngleEnum, photoUploadStatusEnum } from './enums.js';
import { athleteProfiles, users } from './identity.js';

export const bodyMeasurements = pgTable(
  'body_measurements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    measuredAt: timestamp('measured_at', { withTimezone: true }).notNull(),
    weightKg: numeric('weight_kg', { precision: 5, scale: 2, mode: 'number' }),
    bodyFatPercent: numeric('body_fat_percent', { precision: 4, scale: 1, mode: 'number' }),
    chestCm: numeric('chest_cm', { precision: 5, scale: 1, mode: 'number' }),
    waistCm: numeric('waist_cm', { precision: 5, scale: 1, mode: 'number' }),
    hipCm: numeric('hip_cm', { precision: 5, scale: 1, mode: 'number' }),
    rightArmCm: numeric('right_arm_cm', { precision: 5, scale: 1, mode: 'number' }),
    leftArmCm: numeric('left_arm_cm', { precision: 5, scale: 1, mode: 'number' }),
    rightThighCm: numeric('right_thigh_cm', { precision: 5, scale: 1, mode: 'number' }),
    leftThighCm: numeric('left_thigh_cm', { precision: 5, scale: 1, mode: 'number' }),
    calfCm: numeric('calf_cm', { precision: 5, scale: 1, mode: 'number' }),
    notes: text('notes'),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('body_measurements_athlete_measured_idx').on(table.athleteId, table.measuredAt)],
);

/**
 * measurementId is nullable so a standalone photo (not tied to a specific
 * measurement session) is representable; every write path today always sets it.
 */
export const progressPhotos = pgTable(
  'progress_photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    measurementId: uuid('measurement_id').references(() => bodyMeasurements.id, {
      onDelete: 'restrict',
    }),
    storageKey: text('storage_key').notNull(),
    angle: photoAngleEnum('angle').notNull(),
    status: photoUploadStatusEnum('status').notNull().default('pending'),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('progress_photos_athlete_idx').on(table.athleteId),
    index('progress_photos_measurement_idx').on(table.measurementId),
  ],
);
