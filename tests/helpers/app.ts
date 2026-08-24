import { sql } from 'drizzle-orm';
import { afterAll, beforeEach } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import { createDatabase } from '../../src/shared/db/client.js';
import { buildApp } from '../../src/shared/http/app.js';
import { TEST_ENV } from './env.js';

const TABLES = [
  'load_history_entries',
  'set_logs',
  'sessions',
  'assigned_plans',
  'plan_templates',
  'exercises',
  'refresh_tokens',
  'athlete_invites',
  'coach_athlete_relations',
  'athlete_profiles',
  'coach_profiles',
  'users',
];

export async function createTestApp() {
  const env = loadEnv(TEST_ENV);
  const { db, client } = createDatabase(env.DATABASE_URL, 5);
  const app = await buildApp({ env, db });

  await app.ready();

  beforeEach(async () => {
    await db.execute(sql.raw(`truncate table ${TABLES.join(', ')} restart identity cascade`));
  });

  afterAll(async () => {
    await app.close();
    await client.end();
  });

  return { app, db };
}

export async function registerCoach(
  app: Awaited<ReturnType<typeof createTestApp>>['app'],
  overrides: { email?: string; displayName?: string; slug?: string } = {},
) {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email: overrides.email ?? 'coach@ironforge.test',
      password: 'super-secret-pass',
      displayName: overrides.displayName ?? 'Coach Test',
      profile: 'coach',
      slug: overrides.slug ?? 'coach-test',
    },
  });

  return response.json() as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; coachId: string };
  };
}

export async function registerAthlete(
  app: Awaited<ReturnType<typeof createTestApp>>['app'],
  overrides: { email?: string; displayName?: string; inviteToken?: string } = {},
) {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email: overrides.email ?? 'athlete@ironforge.test',
      password: 'super-secret-pass',
      displayName: overrides.displayName ?? 'Athlete Test',
      profile: 'athlete',
      ...(overrides.inviteToken ? { inviteToken: overrides.inviteToken } : {}),
    },
  });

  return response.json() as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; athleteId: string };
  };
}

export function bearer(accessToken: string) {
  return { authorization: `Bearer ${accessToken}` };
}
