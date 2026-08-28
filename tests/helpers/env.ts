import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { createDatabase } from '../../src/shared/db/client.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://ironforge:ironforge@localhost:5432/ironforge_test';

export const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '3333',
  HOST: '127.0.0.1',
  LOG_LEVEL: 'silent',
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_SECRET: 'sYt4kQ9vZpL2hXwR7bNcE1oFdMj8uAgI5rT3nWq6zVxK0lHc',
  ACCESS_TOKEN_TTL: '15m',
  REFRESH_TOKEN_TTL_DAYS: '30',
  CORS_ORIGINS: '',
} satisfies NodeJS.ProcessEnv;

export function databaseUrlFor(suite: string): string {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${databaseNameFor(suite)}`;

  return url.toString();
}

export function baseDatabaseName(): string {
  return new URL(TEST_DATABASE_URL).pathname.replace('/', '');
}

export function databaseNameFor(suite: string): string {
  return `${baseDatabaseName()}_${suite}`.slice(0, 63);
}

export async function createDatabaseIfMissing(name: string): Promise<void> {
  const admin = postgres(adminUrl(), { max: 1 });

  try {
    const [existing] = await admin`select 1 from pg_database where datname = ${name}`;

    if (!existing) {
      await admin.unsafe(`create database "${name}"`);
    }
  } finally {
    await admin.end();
  }
}

export async function provisionDatabaseFor(suite: string): Promise<void> {
  await createDatabaseIfMissing(databaseNameFor(suite));

  const { db, client } = createDatabase(databaseUrlFor(suite), 1);

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
  } finally {
    await client.end();
  }
}

function adminUrl(): string {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = '/postgres';

  return url.toString();
}
