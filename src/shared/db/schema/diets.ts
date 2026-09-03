import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { athleteProfiles, coachProfiles } from './identity.js';

export const dietTemplates = pgTable(
  'diet_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    content: text('content').notNull(),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('diet_templates_coach_idx').on(table.coachId)],
);

export const assignedDiets = pgTable(
  'assigned_diets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    templateId: uuid('template_id').references(() => dietTemplates.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    content: text('content').notNull(),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('assigned_diets_athlete_idx').on(table.athleteId),
    index('assigned_diets_coach_idx').on(table.coachId),
  ],
);
