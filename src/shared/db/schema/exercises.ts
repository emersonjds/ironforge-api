import { sql } from 'drizzle-orm';
import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import {
  equipmentEnum,
  experienceEnum,
  movementPatternEnum,
  muscleEmphasisEnum,
  muscleEnum,
} from './enums.js';
import { coachProfiles } from './identity.js';

export const exercises = pgTable(
  'exercises',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    primaryMuscle: muscleEnum('primary_muscle').notNull(),
    secondaryMuscles: muscleEnum('secondary_muscles').array().notNull().default(sql`'{}'`),
    equipment: equipmentEnum('equipment').notNull(),
    movementPattern: movementPatternEnum('movement_pattern').notNull(),
    isUnilateral: boolean('is_unilateral').notNull().default(false),
    baseExerciseId: uuid('base_exercise_id'),
    variationType: text('variation_type'),
    equipmentDetail: text('equipment_detail'),
    muscleEmphasis: muscleEmphasisEnum('muscle_emphasis'),
    difficultyLevel: experienceEnum('difficulty_level').notNull().default('intermediate'),
    requiresSpotter: boolean('requires_spotter').notNull().default(false),
    riskFlags: text('risk_flags').array().notNull().default(sql`'{}'`),
    instructions: text('instructions'),
    ownerCoachId: uuid('owner_coach_id').references(() => coachProfiles.userId, {
      onDelete: 'restrict',
    }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('exercises_owner_idx').on(table.ownerCoachId),
    index('exercises_primary_muscle_idx').on(table.primaryMuscle),
  ],
);
