import { sql } from 'drizzle-orm';
import { index, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { notificationTypeEnum } from './enums.js';
import { athleteProfiles, coachProfiles } from './identity.js';
import { sessions } from './training.js';

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    type: notificationTypeEnum('type').notNull(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'restrict' }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notifications_coach_read_idx').on(table.coachId, table.readAt),
    index('notifications_coach_created_idx').on(table.coachId, table.createdAt),
    uniqueIndex('notifications_session_completed_unique')
      .on(table.sessionId)
      .where(sql`${table.type} = 'session_completed'`),
  ],
);
