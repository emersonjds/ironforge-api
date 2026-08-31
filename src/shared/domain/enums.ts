import { z } from 'zod';

export const MUSCLES = [
  'chest',
  'back_lats',
  'back_upper',
  'back_lower',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'shoulders_front',
  'shoulders_side',
  'shoulders_rear',
  'biceps',
  'triceps',
  'forearms',
  'core',
] as const;

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'smith',
  'band',
] as const;

export const MOVEMENT_PATTERNS = [
  'push_h',
  'push_v',
  'pull_h',
  'pull_v',
  'squat',
  'hinge',
  'lunge',
  'carry',
  'isolation',
] as const;

export const SET_TYPES = ['warmup', 'working', 'backoff', 'dropset', 'myorep'] as const;
export const MUSCLE_EMPHASES = ['stretch', 'peak', 'mid_range'] as const;
export const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const GOALS = ['hypertrophy', 'strength', 'cutting', 'recomp'] as const;
export const UNIT_SYSTEMS = ['kg', 'lb'] as const;
export const ATHLETE_GENDERS = ['male', 'female'] as const;
export const VIDEO_PERFORMER_PREFS = ['same', 'any'] as const;
export const RELATION_STATUSES = ['pending', 'active', 'suspended', 'terminated'] as const;
export const ASSIGNED_PLAN_STATUSES = ['active', 'paused', 'completed', 'archived'] as const;
export const WEEK_VISIBILITIES = ['current_only', 'current_and_next', 'all'] as const;
export const INVALIDATION_REASONS = [
  'manual_override',
  'weight_change_requested',
  'coach_reset',
] as const;
export const PERFORMER_GENDERS = ['male', 'female', 'all'] as const;
export const VIDEO_SOURCES = ['upload', 'youtube'] as const;
export const VIDEO_STATUSES = ['pending', 'processing', 'ready', 'error'] as const;
export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'phone', 'random'] as const;
export const PHOTO_ANGLES = ['front', 'back', 'side'] as const;
export const PHOTO_UPLOAD_STATUSES = ['pending', 'ready'] as const;
export const NOTIFICATION_TYPES = ['session_completed'] as const;

export const muscleSchema = z.enum(MUSCLES);
export const equipmentSchema = z.enum(EQUIPMENT);
export const movementPatternSchema = z.enum(MOVEMENT_PATTERNS);
export const setTypeSchema = z.enum(SET_TYPES);
export const muscleEmphasisSchema = z.enum(MUSCLE_EMPHASES);
export const experienceSchema = z.enum(EXPERIENCE_LEVELS);
export const goalSchema = z.enum(GOALS);
export const unitSystemSchema = z.enum(UNIT_SYSTEMS);
export const athleteGenderSchema = z.enum(ATHLETE_GENDERS);
export const videoPerformerPrefSchema = z.enum(VIDEO_PERFORMER_PREFS);
export const relationStatusSchema = z.enum(RELATION_STATUSES);
export const assignedPlanStatusSchema = z.enum(ASSIGNED_PLAN_STATUSES);
export const weekVisibilitySchema = z.enum(WEEK_VISIBILITIES);
export const invalidationReasonSchema = z.enum(INVALIDATION_REASONS);
export const performerGenderSchema = z.enum(PERFORMER_GENDERS);
export const videoSourceSchema = z.enum(VIDEO_SOURCES);
export const videoStatusSchema = z.enum(VIDEO_STATUSES);
export const pixKeyTypeSchema = z.enum(PIX_KEY_TYPES);
export const photoAngleSchema = z.enum(PHOTO_ANGLES);
export const photoUploadStatusSchema = z.enum(PHOTO_UPLOAD_STATUSES);
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
