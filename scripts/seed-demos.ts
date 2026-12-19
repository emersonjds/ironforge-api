import { and, eq, isNull } from 'drizzle-orm';
import { PLATFORM_DEMOS } from '../src/modules/videos/seed.js';
import { loadEnv } from '../src/shared/config/env.js';
import type { Database } from '../src/shared/db/client.js';
import { createDatabase } from '../src/shared/db/client.js';
import { exerciseDemos, exercises, videos } from '../src/shared/db/schema/index.js';
import { youtubeUrls } from '../src/shared/storage/youtube.js';

export async function linkPlatformDemos(db: Database) {
  let linked = 0;
  let missingExercise = 0;

  for (const demo of PLATFORM_DEMOS) {
    const [exercise] = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.name, demo.exerciseName), isNull(exercises.ownerCoachId)))
      .limit(1);

    if (!exercise) {
      missingExercise += 1;
      continue;
    }

    const [existing] = await db
      .select({ id: videos.id })
      .from(videos)
      .where(and(eq(videos.youtubeVideoId, demo.youtubeId), isNull(videos.coachId)))
      .limit(1);

    if (existing) {
      await db
        .update(videos)
        .set({ title: demo.exerciseName, performerGender: demo.performerGender ?? 'all' })
        .where(eq(videos.id, existing.id));
    }

    const videoId =
      existing?.id ??
      (
        await db
          .insert(videos)
          .values({
            coachId: null,
            source: 'youtube',
            title: demo.exerciseName,
            status: 'ready',
            youtubeVideoId: demo.youtubeId,
            thumbnailUrl: youtubeUrls(demo.youtubeId).thumbnailUrl,
            performerGender: demo.performerGender ?? 'all',
          })
          .returning({ id: videos.id })
      )[0]!.id;

    const [linkedAlready] = await db
      .select({ id: exerciseDemos.id })
      .from(exerciseDemos)
      .where(
        and(
          eq(exerciseDemos.exerciseId, exercise.id),
          eq(exerciseDemos.videoId, videoId),
          isNull(exerciseDemos.coachId),
        ),
      )
      .limit(1);

    if (!linkedAlready) {
      await db.insert(exerciseDemos).values({
        exerciseId: exercise.id,
        videoId,
        coachId: null,
        isPrimary: demo.isPrimary ?? true,
        coachNote: demo.coachNote ?? null,
      });
    }

    linked += 1;
  }

  return { linked, missingExercise };
}

async function main() {
  const env = loadEnv();
  const { db, client } = createDatabase(env.DATABASE_URL, 1);

  const { linked, missingExercise } = await linkPlatformDemos(db);

  await client.end();

  console.log(`Linked ${linked} platform demos.`);

  if (missingExercise > 0) {
    console.log(`Skipped ${missingExercise} demos: exercise not found in the global catalog.`);
  }
}

const isMainModule = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;

if (isMainModule) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
