import { and, eq, isNull } from 'drizzle-orm';
import { GLOBAL_EXERCISES } from '../src/modules/exercises/seed.js';
import { loadEnv } from '../src/shared/config/env.js';
import { createDatabase } from '../src/shared/db/client.js';
import { exercises } from '../src/shared/db/schema/index.js';

async function main() {
  const env = loadEnv();
  const { db, client } = createDatabase(env.DATABASE_URL);

  for (const exercise of GLOBAL_EXERCISES) {
    const [existing] = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.name, exercise.name), isNull(exercises.ownerCoachId)))
      .limit(1);

    if (existing) {
      await db.update(exercises).set(exercise).where(eq(exercises.id, existing.id));
    } else {
      await db.insert(exercises).values(exercise);
    }
  }

  console.log(`Seeded ${GLOBAL_EXERCISES.length} global exercises.`);
  await client.end();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
