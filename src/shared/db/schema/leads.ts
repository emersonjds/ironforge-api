import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const leads = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    whatsapp: text('whatsapp'),
    audience: text('audience', { enum: ['coach', 'athlete'] })
      .notNull()
      .default('coach'),
    studentRange: text('student_range'),
    source: text('source').notNull(),
    consentVersion: text('consent_version').notNull(),
    consentedAt: timestamp('consented_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('leads_email_created_idx').on(table.email, table.createdAt),
    check('leads_audience_check', sql`${table.audience} in ('coach', 'athlete')`),
    check(
      'leads_coach_student_range_check',
      sql`(${table.audience} = 'coach') = (${table.studentRange} is not null)`,
    ),
  ],
);
