import { and, eq, isNull } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { linkPlatformDemos } from '../../scripts/seed-demos.js';
import { seedGlobalExercises } from '../../src/modules/exercises/repository.js';
import { GLOBAL_EXERCISES } from '../../src/modules/exercises/seed.js';
import { PLATFORM_DEMOS } from '../../src/modules/videos/seed.js';
import { exerciseDemos, exercises, videos } from '../../src/shared/db/schema/index.js';
import { createTestApp } from '../helpers/app.js';

const { db } = await createTestApp();

describe('platform demo videos seed', () => {
  it('titles every catalog video with the pt-BR name of the exercise it demonstrates', async () => {
    await seedGlobalExercises(db);
    await db.insert(videos).values({
      coachId: null,
      source: 'youtube',
      title: 'How To: Cable Crunch',
      status: 'ready',
      youtubeVideoId: 'kbwnfTu9p3M',
    });

    await linkPlatformDemos(db);

    const rows = await db
      .select({ title: videos.title, exerciseName: exercises.name })
      .from(videos)
      .innerJoin(exerciseDemos, eq(exerciseDemos.videoId, videos.id))
      .innerJoin(exercises, eq(exercises.id, exerciseDemos.exerciseId))
      .where(and(isNull(videos.coachId), isNull(exerciseDemos.coachId)));

    expect(rows).toHaveLength(PLATFORM_DEMOS.length);

    for (const row of rows) {
      expect(row.title).not.toMatch(/how.?to/i);
      expect(row.title).toBe(row.exerciseName);
    }

    const [crunch] = await db
      .select({ title: videos.title })
      .from(videos)
      .where(eq(videos.youtubeVideoId, 'kbwnfTu9p3M'));
    expect(crunch?.title).toBe('Abdominal na polia');
  });

  it('only demonstrates exercises from the global catalog', () => {
    const catalogNames = new Set(GLOBAL_EXERCISES.map((exercise) => exercise.name));

    for (const demo of PLATFORM_DEMOS) {
      expect(catalogNames.has(demo.exerciseName)).toBe(true);
    }
  });
});
