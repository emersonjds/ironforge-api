import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { loadEnv } from '../config/env.js';
import { createDatabase } from './client.js';

const env = loadEnv();
const { db, client } = createDatabase(
  env.DATABASE_URL,
  1,
  env.NODE_ENV === 'production' && env.DATABASE_SSL === 'verify-full',
);

await migrate(db, { migrationsFolder: './drizzle' });
await client.end();
