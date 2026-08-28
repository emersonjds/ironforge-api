import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, expect } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import { createDatabase } from '../../src/shared/db/client.js';
import { buildApp } from '../../src/shared/http/app.js';
import { TEST_ENV, databaseUrlFor, provisionDatabaseFor } from './env.js';

/**
 * Every test file gets its own database. Sharing one lets the truncate of a file
 * wipe rows another file is mid-test on, which surfaces as foreign keys pointing
 * at users that vanished.
 */
export async function createTestApp(envOverrides: Partial<NodeJS.ProcessEnv> = {}) {
  const suite = suiteNameFromPath(expect.getState().testPath);

  await provisionDatabaseFor(suite);

  const env = loadEnv({ ...TEST_ENV, ...envOverrides, DATABASE_URL: databaseUrlFor(suite) });
  const { db, client } = createDatabase(env.DATABASE_URL, 5);
  const app = await buildApp({ env, db });

  await app.ready();

  const tables = await listTables(db);

  beforeEach(async () => {
    await db.execute(sql.raw(`truncate table ${tables.join(', ')} restart identity cascade`));
  });

  afterAll(async () => {
    await app.close();
    await client.end();
  });

  return { app, db };
}

function suiteNameFromPath(testPath: string | undefined): string {
  const file = testPath?.split('/').pop() ?? 'shared';

  return file.replace(/\.test\.ts$/, '').replace(/[^a-z0-9]+/gi, '_');
}

async function listTables(db: ReturnType<typeof createDatabase>['db']) {
  const rows = await db.execute<{ table_name: string }>(
    sql`select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
          and table_name <> '__drizzle_migrations'`,
  );

  return rows.map((row) => `"${row.table_name}"`);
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
    user: { id: string; email: string; coachId: string };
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
