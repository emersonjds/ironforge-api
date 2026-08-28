import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDatabase } from '../../src/shared/db/client.js';
import { baseDatabaseName, createDatabaseIfMissing, TEST_DATABASE_URL } from './env.js';

export default async function setup() {
  await createDatabaseIfMissing(baseDatabaseName());

  const { db, client } = createDatabase(TEST_DATABASE_URL, 1);

  await migrate(db, { migrationsFolder: './drizzle' });
  await client.end();
}
