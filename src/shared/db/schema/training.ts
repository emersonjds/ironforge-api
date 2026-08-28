import { index, integer, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { invalidationReasonEnum, setTypeEnum } from './enums.js';
import { exercises } from './exercises.js';
import { athleteProfiles } from './identity.js';
import { assignedPlans } from './plans.js';

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    assignedPlanId: uuid('assigned_plan_id').references(() => assignedPlans.id, {
      onDelete: 'restrict',
    }),
    planDayId: uuid('plan_day_id'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    bodyweightKg: numeric('bodyweight_kg', { precision: 5, scale: 2, mode: 'number' }),
    perceivedFatigue: integer('perceived_fatigue'),
    notes: text('notes'),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('sessions_athlete_started_idx').on(table.athleteId, table.startedAt)],
);

export const setLogs = pgTable(
  'set_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'restrict' }),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'restrict' }),
    planExerciseId: uuid('plan_exercise_id'),
    assignedPlanId: uuid('assigned_plan_id').references(() => assignedPlans.id, {
      onDelete: 'restrict',
    }),
    setIndex: integer('set_index').notNull(),
    type: setTypeEnum('type').notNull().default('working'),
    weight: numeric('weight', { precision: 6, scale: 2, mode: 'number' }).notNull(),
    reps: integer('reps').notNull(),
    rir: integer('rir'),
    restTakenSeconds: integer('rest_taken_seconds'),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    originalWeight: numeric('original_weight', { precision: 6, scale: 2, mode: 'number' }),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('set_logs_session_idx').on(table.sessionId),
    index('set_logs_exercise_idx').on(table.exerciseId),
  ],
);

export const loadHistoryEntries = pgTable(
  'load_history_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'restrict' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'restrict' }),
    setLogId: uuid('set_log_id')
      .notNull()
      .references(() => setLogs.id, { onDelete: 'restrict' }),
    weight: numeric('weight', { precision: 6, scale: 2, mode: 'number' }).notNull(),
    reps: integer('reps').notNull(),
    rir: integer('rir'),
    setType: setTypeEnum('set_type').notNull(),
    performedAt: timestamp('performed_at', { withTimezone: true }).notNull(),
    invalidatedAt: timestamp('invalidated_at', { withTimezone: true }),
    invalidationReason: invalidationReasonEnum('invalidation_reason'),
  },
  (table) => [
    index('load_history_athlete_exercise_idx').on(
      table.athleteId,
      table.exerciseId,
      table.performedAt,
    ),
    index('load_history_athlete_performed_idx').on(table.athleteId, table.performedAt),
  ],
);
