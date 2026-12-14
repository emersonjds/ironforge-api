import { describe, expect, it } from 'vitest';
import { exercises } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function seedGlobalExercise(overrides: Partial<typeof exercises.$inferInsert> = {}) {
  const [row] = await db
    .insert(exercises)
    .values({
      name: 'Barbell Bench Press',
      primaryMuscle: 'chest',
      equipment: 'barbell',
      movementPattern: 'push_h',
      ...overrides,
    })
    .returning();

  return row!;
}

function createBody(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    name: 'Coach Custom Curl',
    primaryMuscle: 'biceps',
    equipment: 'dumbbell',
    movementPattern: 'isolation',
    ...overrides,
  };
}

describe('exercises', () => {
  it('rejects an unauthenticated request', async () => {
    const response = await app.inject({ method: 'GET', url: '/exercises' });

    expect(response.statusCode).toBe(401);
  });

  it('creates a custom exercise owned by the authenticated coach, ignoring a spoofed ownerCoachId', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ ownerCoachId: 'not-the-coach' }),
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().ownerCoachId).toBe(coach.user.coachId);
  });

  it('rejects creating a custom exercise without a coach profile', async () => {
    const athlete = await registerAthlete(app);

    const response = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(athlete.accessToken),
      payload: createBody(),
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('COACH_PROFILE_REQUIRED');
  });

  it('lists global exercises plus the coach own custom, never another coach custom', async () => {
    const global = await seedGlobalExercise();
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });

    const own = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ name: 'My Custom Curl' }),
    });

    await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(otherCoach.accessToken),
      payload: createBody({ name: 'Their Custom Curl' }),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/exercises',
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    const names = body.items.map((item: { name: string }) => item.name);

    expect(names).toContain(global.name);
    expect(names).toContain('My Custom Curl');
    expect(names).not.toContain('Their Custom Curl');
    expect(body.total).toBe(names.length);
    void own;
  });

  it('lets an authenticated athlete list only global exercises, never any coach custom', async () => {
    const global = await seedGlobalExercise();
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);

    await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ name: 'Coach Only Curl' }),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/exercises',
      headers: bearer(athlete.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const names = response.json().items.map((item: { name: string }) => item.name);
    expect(names).toContain(global.name);
    expect(names).not.toContain('Coach Only Curl');
  });

  it('returns 404 to an athlete for a coach custom exercise by id', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    const created = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody(),
    });

    const response = await app.inject({
      method: 'GET',
      url: `/exercises/${created.json().id}`,
      headers: bearer(athlete.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('EXERCISE_NOT_FOUND');
  });

  it('returns 404, not 403, for another coach custom exercise by id', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });

    const created = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(otherCoach.accessToken),
      payload: createBody(),
    });

    const response = await app.inject({
      method: 'GET',
      url: `/exercises/${created.json().id}`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('EXERCISE_NOT_FOUND');
  });

  it('returns a global exercise by id to any authenticated coach', async () => {
    const global = await seedGlobalExercise();
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'GET',
      url: `/exercises/${global.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().id).toBe(global.id);
  });

  it('forbids editing a global exercise', async () => {
    const global = await seedGlobalExercise();
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'PATCH',
      url: `/exercises/${global.id}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Hacked Name' },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('GLOBAL_EXERCISE_IMMUTABLE');
  });

  it('returns 404 when editing or deleting another coach custom exercise', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });

    const created = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(otherCoach.accessToken),
      payload: createBody(),
    });
    const id = created.json().id;

    const patch = await app.inject({
      method: 'PATCH',
      url: `/exercises/${id}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Stolen Name' },
    });
    expect(patch.statusCode).toBe(404);
    expect(patch.json().error.code).toBe('EXERCISE_NOT_FOUND');

    const remove = await app.inject({
      method: 'DELETE',
      url: `/exercises/${id}`,
      headers: bearer(coach.accessToken),
    });
    expect(remove.statusCode).toBe(404);
    expect(remove.json().error.code).toBe('EXERCISE_NOT_FOUND');
  });

  it('updates and soft deletes the coach own custom exercise, removing it from listings', async () => {
    const coach = await registerCoach(app);

    const created = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody(),
    });
    const id = created.json().id;

    const patch = await app.inject({
      method: 'PATCH',
      url: `/exercises/${id}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Updated Curl' },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().name).toBe('Updated Curl');

    const remove = await app.inject({
      method: 'DELETE',
      url: `/exercises/${id}`,
      headers: bearer(coach.accessToken),
    });
    expect(remove.statusCode).toBe(204);

    const getAfterDelete = await app.inject({
      method: 'GET',
      url: `/exercises/${id}`,
      headers: bearer(coach.accessToken),
    });
    expect(getAfterDelete.statusCode).toBe(404);

    const list = await app.inject({
      method: 'GET',
      url: '/exercises',
      headers: bearer(coach.accessToken),
    });
    const names = list.json().items.map((item: { name: string }) => item.name);
    expect(names).not.toContain('Updated Curl');
  });

  it('filters by muscle, equipment, movement pattern, difficulty and case-insensitive search', async () => {
    const coach = await registerCoach(app);

    await seedGlobalExercise({
      name: 'Barbell Back Squat',
      primaryMuscle: 'quads',
      equipment: 'barbell',
      movementPattern: 'squat',
      difficultyLevel: 'advanced',
    });
    await seedGlobalExercise({
      name: 'Dumbbell Lateral Raise',
      primaryMuscle: 'shoulders_side',
      equipment: 'dumbbell',
      movementPattern: 'isolation',
      difficultyLevel: 'beginner',
    });

    const byMuscle = await app.inject({
      method: 'GET',
      url: '/exercises?primaryMuscle=quads',
      headers: bearer(coach.accessToken),
    });
    expect(byMuscle.json().items.map((item: { name: string }) => item.name)).toEqual([
      'Barbell Back Squat',
    ]);

    const byEquipment = await app.inject({
      method: 'GET',
      url: '/exercises?equipment=dumbbell',
      headers: bearer(coach.accessToken),
    });
    expect(byEquipment.json().items.map((item: { name: string }) => item.name)).toEqual([
      'Dumbbell Lateral Raise',
    ]);

    const byPattern = await app.inject({
      method: 'GET',
      url: '/exercises?movementPattern=squat',
      headers: bearer(coach.accessToken),
    });
    expect(byPattern.json().items.map((item: { name: string }) => item.name)).toEqual([
      'Barbell Back Squat',
    ]);

    const byDifficulty = await app.inject({
      method: 'GET',
      url: '/exercises?difficultyLevel=beginner',
      headers: bearer(coach.accessToken),
    });
    expect(byDifficulty.json().items.map((item: { name: string }) => item.name)).toEqual([
      'Dumbbell Lateral Raise',
    ]);

    const bySearch = await app.inject({
      method: 'GET',
      url: '/exercises?search=barbell back',
      headers: bearer(coach.accessToken),
    });
    expect(bySearch.json().items.map((item: { name: string }) => item.name)).toEqual([
      'Barbell Back Squat',
    ]);
  });

  it('filters by base exercise, returning only its variations', async () => {
    const coach = await registerCoach(app);
    const base = await seedGlobalExercise({ name: 'Agachamento livre com barra', primaryMuscle: 'quads' });
    await seedGlobalExercise({
      name: 'Agachamento no smith',
      primaryMuscle: 'quads',
      equipment: 'smith',
      baseExerciseId: base.id,
      variationType: 'smith',
    });
    await seedGlobalExercise({ name: 'Leg press', primaryMuscle: 'quads', equipment: 'machine' });

    const response = await app.inject({
      method: 'GET',
      url: `/exercises?baseExerciseId=${base.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().items.map((item: { name: string }) => item.name)).toEqual([
      'Agachamento no smith',
    ]);
  });

  it('filters by owner, mine returning only the caller custom and catalog only globals, in items and total', async () => {
    const global = await seedGlobalExercise({ name: 'Catalog Squat', primaryMuscle: 'quads' });
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });

    await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ name: 'My Custom Curl' }),
    });
    await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(otherCoach.accessToken),
      payload: createBody({ name: 'Their Custom Curl' }),
    });

    const listByOwner = async (owner: string) => {
      const response = await app.inject({
        method: 'GET',
        url: `/exercises?owner=${owner}`,
        headers: bearer(coach.accessToken),
      });
      const body = response.json();

      return { names: body.items.map((item: { name: string }) => item.name), total: body.total };
    };

    expect(await listByOwner('mine')).toEqual({ names: ['My Custom Curl'], total: 1 });
    expect(await listByOwner('catalog')).toEqual({ names: [global.name], total: 1 });
  });

  it('returns no exercise to an athlete filtering by owner mine', async () => {
    await seedGlobalExercise();
    const athlete = await registerAthlete(app);

    const response = await app.inject({
      method: 'GET',
      url: '/exercises?owner=mine',
      headers: bearer(athlete.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ items: [], total: 0 });
  });

  it('accepts a catalog or own base exercise and answers 404 for another coach or unknown base', async () => {
    const catalogBase = await seedGlobalExercise({ name: 'Catalog Curl', primaryMuscle: 'biceps' });
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });

    const theirs = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(otherCoach.accessToken),
      payload: createBody({ name: 'Their Custom Curl' }),
    });

    const variation = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ name: 'My Curl Variation', baseExerciseId: catalogBase.id }),
    });
    expect(variation.statusCode).toBe(201);
    expect(variation.json().baseExerciseId).toBe(catalogBase.id);

    const ownBased = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ name: 'My Second Variation', baseExerciseId: variation.json().id }),
    });
    expect(ownBased.statusCode).toBe(201);

    const fromOtherCoach = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: createBody({ name: 'Stolen Base', baseExerciseId: theirs.json().id }),
    });
    expect(fromOtherCoach.statusCode).toBe(404);
    expect(fromOtherCoach.json().error.code).toBe('BASE_EXERCISE_NOT_FOUND');

    const unknownOnUpdate = await app.inject({
      method: 'PATCH',
      url: `/exercises/${variation.json().id}`,
      headers: bearer(coach.accessToken),
      payload: { baseExerciseId: '00000000-0000-4000-8000-000000000000' },
    });
    expect(unknownOnUpdate.statusCode).toBe(404);
    expect(unknownOnUpdate.json().error.code).toBe('BASE_EXERCISE_NOT_FOUND');

    const otherOnUpdate = await app.inject({
      method: 'PATCH',
      url: `/exercises/${variation.json().id}`,
      headers: bearer(coach.accessToken),
      payload: { baseExerciseId: theirs.json().id },
    });
    expect(otherOnUpdate.statusCode).toBe(404);

    const cleared = await app.inject({
      method: 'PATCH',
      url: `/exercises/${variation.json().id}`,
      headers: bearer(coach.accessToken),
      payload: { baseExerciseId: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().baseExerciseId).toBeNull();
  });

  it('paginates with limit and offset', async () => {
    const coach = await registerCoach(app);

    for (let i = 0; i < 5; i += 1) {
      await seedGlobalExercise({ name: `Pagination Exercise ${i}`, primaryMuscle: 'core' });
    }

    const firstPage = await app.inject({
      method: 'GET',
      url: '/exercises?limit=2&offset=0',
      headers: bearer(coach.accessToken),
    });
    expect(firstPage.json().items).toHaveLength(2);
    expect(firstPage.json().total).toBe(5);

    const secondPage = await app.inject({
      method: 'GET',
      url: '/exercises?limit=2&offset=2',
      headers: bearer(coach.accessToken),
    });
    expect(secondPage.json().items).toHaveLength(2);
  });
});
