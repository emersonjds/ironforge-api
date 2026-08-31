import { pgEnum } from 'drizzle-orm/pg-core';
import {
  ASSIGNED_PLAN_STATUSES,
  ATHLETE_GENDERS,
  EQUIPMENT,
  EXPERIENCE_LEVELS,
  GOALS,
  INVALIDATION_REASONS,
  MOVEMENT_PATTERNS,
  MUSCLES,
  MUSCLE_EMPHASES,
  NOTIFICATION_TYPES,
  PERFORMER_GENDERS,
  PHOTO_ANGLES,
  PHOTO_UPLOAD_STATUSES,
  PIX_KEY_TYPES,
  RELATION_STATUSES,
  SET_TYPES,
  UNIT_SYSTEMS,
  VIDEO_PERFORMER_PREFS,
  VIDEO_SOURCES,
  VIDEO_STATUSES,
  WEEK_VISIBILITIES,
} from '../../domain/enums.js';

export const muscleEnum = pgEnum('muscle', MUSCLES);
export const equipmentEnum = pgEnum('equipment', EQUIPMENT);
export const movementPatternEnum = pgEnum('movement_pattern', MOVEMENT_PATTERNS);
export const setTypeEnum = pgEnum('set_type', SET_TYPES);
export const muscleEmphasisEnum = pgEnum('muscle_emphasis', MUSCLE_EMPHASES);
export const experienceEnum = pgEnum('experience', EXPERIENCE_LEVELS);
export const goalEnum = pgEnum('goal', GOALS);
export const unitSystemEnum = pgEnum('unit_system', UNIT_SYSTEMS);
export const athleteGenderEnum = pgEnum('athlete_gender', ATHLETE_GENDERS);
export const videoPerformerPrefEnum = pgEnum('video_performer_pref', VIDEO_PERFORMER_PREFS);
export const relationStatusEnum = pgEnum('relation_status', RELATION_STATUSES);
export const assignedPlanStatusEnum = pgEnum('assigned_plan_status', ASSIGNED_PLAN_STATUSES);
export const weekVisibilityEnum = pgEnum('week_visibility', WEEK_VISIBILITIES);
export const invalidationReasonEnum = pgEnum('invalidation_reason', INVALIDATION_REASONS);
export const performerGenderEnum = pgEnum('performer_gender', PERFORMER_GENDERS);
export const videoSourceEnum = pgEnum('video_source', VIDEO_SOURCES);
export const videoStatusEnum = pgEnum('video_status', VIDEO_STATUSES);
export const pixKeyTypeEnum = pgEnum('pix_key_type', PIX_KEY_TYPES);
export const photoAngleEnum = pgEnum('photo_angle', PHOTO_ANGLES);
export const photoUploadStatusEnum = pgEnum('photo_upload_status', PHOTO_UPLOAD_STATUSES);
export const notificationTypeEnum = pgEnum('notification_type', NOTIFICATION_TYPES);
