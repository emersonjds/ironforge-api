import { sql } from 'drizzle-orm';
import { date, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { PlanDay, WeekConfig } from '../../domain/plan.js';
import { assignedPlanStatusEnum, experienceEnum, goalEnum, weekVisibilityEnum } from './enums.js';
import { athleteProfiles, coachProfiles } from './identity.js';

export const planTemplates = pgTable(
  'plan_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    weeks: integer('weeks').notNull(),
    targetLevel: experienceEnum('target_level').notNull().default('intermediate'),
    targetGoal: goalEnum('target_goal').notNull().default('hypertrophy'),
    description: text('description'),
    days: jsonb('days').$type<PlanDay[]>().notNull().default(sql`'[]'::jsonb`),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('plan_templates_coach_idx').on(table.coachId)],
);

export const assignedPlans = pgTable(
  'assigned_plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    coachId: uuid('coach_id').references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    templateId: uuid('template_id').references(() => planTemplates.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    weeks: integer('weeks').notNull(),
    startDate: date('start_date').notNull(),
    status: assignedPlanStatusEnum('status').notNull().default('active'),
    days: jsonb('days').$type<PlanDay[]>().notNull().default(sql`'[]'::jsonb`),
    weekConfigs: jsonb('week_configs').$type<WeekConfig[]>().notNull().default(sql`'[]'::jsonb`),
    weekVisibility: weekVisibilityEnum('week_visibility').notNull().default('current_and_next'),
    coachNotes: text('coach_notes'),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('assigned_plans_athlete_idx').on(table.athleteId),
    index('assigned_plans_coach_idx').on(table.coachId),
  ],
);
