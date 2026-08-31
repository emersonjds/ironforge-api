import { GLOBAL_EXERCISES } from '../src/modules/exercises/seed.js';
import { seedGlobalExercises } from '../src/modules/exercises/repository.js';
import { loadEnv } from '../src/shared/config/env.js';
import { createDatabase } from '../src/shared/db/client.js';

async function main() {
  const env = loadEnv();
  const { db, client } = createDatabase(env.DATABASE_URL);

  await seedGlobalExercises(db);

  console.log(`Seeded ${GLOBAL_EXERCISES.length} global exercises.`);
  await client.end();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
