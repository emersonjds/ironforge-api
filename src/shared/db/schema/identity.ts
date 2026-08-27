import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  experienceEnum,
  goalEnum,
  muscleEnum,
  pixKeyTypeEnum,
  relationStatusEnum,
  unitSystemEnum,
  videoPerformerPrefEnum,
} from './enums.js';

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('users_email_unique').on(sql`lower(${table.email})`)],
);

export const coachProfiles = pgTable(
  'coach_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    bio: text('bio'),
    cref: text('cref'),
    specialties: muscleEnum('specialties').array().notNull().default(sql`'{}'`),
    maxAthletes: integer('max_athletes'),
    pixKey: text('pix_key'),
    pixKeyType: pixKeyTypeEnum('pix_key_type'),
    monthlyPriceCents: integer('monthly_price_cents'),
    paymentNotes: text('payment_notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('coach_profiles_slug_unique').on(table.slug)],
);

export const athleteProfiles = pgTable(
  'athlete_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'restrict' }),
    coachId: uuid('coach_id').references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    goal: goalEnum('goal').notNull().default('hypertrophy'),
    experienceLevel: experienceEnum('experience_level').notNull().default('intermediate'),
    unitSystem: unitSystemEnum('unit_system').notNull().default('kg'),
    bodyweightKg: numeric('bodyweight_kg', { precision: 5, scale: 2, mode: 'number' }),
    restrictions: text('restrictions').array().notNull().default(sql`'{}'`),
    videoPerformerPref: videoPerformerPrefEnum('video_performer_pref').notNull().default('any'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('athlete_profiles_coach_idx').on(table.coachId)],
);

export const coachAthleteRelations = pgTable(
  'coach_athlete_relations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athleteProfiles.userId, { onDelete: 'restrict' }),
    status: relationStatusEnum('status').notNull().default('pending'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    terminatedAt: timestamp('terminated_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('coach_athlete_relations_pair_unique').on(table.coachId, table.athleteId),
    index('coach_athlete_relations_coach_idx').on(table.coachId),
    index('coach_athlete_relations_athlete_idx').on(table.athleteId),
  ],
);

export const athleteInvites = pgTable(
  'athlete_invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coachProfiles.userId, { onDelete: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    email: text('email'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedBy: uuid('accepted_by').references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('athlete_invites_token_unique').on(table.tokenHash),
    index('athlete_invites_coach_idx').on(table.coachId),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    familyId: uuid('family_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    replacedBy: uuid('replaced_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('refresh_tokens_hash_unique').on(table.tokenHash),
    index('refresh_tokens_family_idx').on(table.familyId),
  ],
);

export const usersRelations = relations(users, ({ one }) => ({
  coachProfile: one(coachProfiles, { fields: [users.id], references: [coachProfiles.userId] }),
  athleteProfile: one(athleteProfiles, { fields: [users.id], references: [athleteProfiles.userId] }),
}));
