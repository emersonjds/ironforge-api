import { describe, expect, it } from 'vitest';
import { exercises } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function seedExercise(overrides: Partial<typeof exercises.$inferInsert> = {}) {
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

function dayPayload(exerciseId: string, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    slotLabel: 'A',
    slotIndex: 0,
    name: 'Push Day',
    exercises: [
      {
        exerciseId,
        order: 0,
        targetSets: 3,
        repRangeMin: 8,
        repRangeMax: 12,
        restSeconds: 90,
        targetRir: 2,
      },
    ],
    ...overrides,
  };
}

function templateBody(exerciseId: string, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    name: 'Hypertrophy Block',
    weeks: 4,
    days: [dayPayload(exerciseId)],
    ...overrides,
  };
}

describe('plan-templates', () => {
  it('rejects an unauthenticated request', async () => {
    const response = await app.inject({ method: 'GET', url: '/plan-templates' });

    expect(response.statusCode).toBe(401);
  });

  it('creates a plan template, generating server-side ids and ignoring client-supplied ids', async () => {
    const coach = await registerCoach(app);
    const exercise = await seedExercise();

    const response = await app.inject({
      method: 'POST',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
      payload: templateBody(exercise.id, {
        days: [dayPayload(exercise.id, { id: 'client-supplied-id' })],
      }),
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();

    expect(body.coachId).toBe(coach.user.coachId);
    expect(body.version).toBe(1);
    expect(body.days).toHaveLength(1);
    expect(body.days[0].id).not.toBe('client-supplied-id');
    expect(body.days[0].id).toBeTypeOf('string');
    expect(body.days[0].exercises[0].id).toBeTypeOf('string');
    expect(body.days[0].exercises[0].exerciseId).toBe(exercise.id);
  });

  it('rejects a template referencing an unknown or invisible exercise', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, {
      email: 'other@ironforge.test',
      slug: 'other-coach',
    });
    const foreignExercise = await seedExercise({
      name: 'Foreign Custom Curl',
      ownerCoachId: otherCoach.user.coachId,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
      payload: templateBody(foreignExercise.id),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('UNKNOWN_EXERCISE');
    expect(response.json().error.details.exerciseIds).toContain(foreignExercise.id);
  });

  it('lists, gets, updates, and soft-deletes a template, isolating other coaches with 404', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, {
      email: 'other2@ironforge.test',
      slug: 'other-coach-2',
    });
    const exercise = await seedExercise();

    const created = await app.inject({
      method: 'POST',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
      payload: templateBody(exercise.id),
    });
    const templateId = created.json().id as string;

    const list = await app.inject({
      method: 'GET',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);

    const foreignGet = await app.inject({
      method: 'GET',
      url: `/plan-templates/${templateId}`,
      headers: bearer(otherCoach.accessToken),
    });

    expect(foreignGet.statusCode).toBe(404);
    expect(foreignGet.json().error.code).toBe('PLAN_TEMPLATE_NOT_FOUND');

    const updated = await app.inject({
      method: 'PATCH',
      url: `/plan-templates/${templateId}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Renamed Block' },
    });

    expect(updated.statusCode).toBe(200);
    expect(updated.json().name).toBe('Renamed Block');
    expect(updated.json().version).toBe(2);
    expect(updated.json().days).toHaveLength(1);

    const foreignPatch = await app.inject({
      method: 'PATCH',
      url: `/plan-templates/${templateId}`,
      headers: bearer(otherCoach.accessToken),
      payload: { name: 'Hijacked' },
    });

    expect(foreignPatch.statusCode).toBe(404);

    const foreignDelete = await app.inject({
      method: 'DELETE',
      url: `/plan-templates/${templateId}`,
      headers: bearer(otherCoach.accessToken),
    });

    expect(foreignDelete.statusCode).toBe(404);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/plan-templates/${templateId}`,
      headers: bearer(coach.accessToken),
    });

    expect(deleted.statusCode).toBe(204);

    const afterDelete = await app.inject({
      method: 'GET',
      url: `/plan-templates/${templateId}`,
      headers: bearer(coach.accessToken),
    });

    expect(afterDelete.statusCode).toBe(404);

    const listAfterDelete = await app.inject({
      method: 'GET',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
    });

    expect(listAfterDelete.json().items).toHaveLength(0);
  });

  it('filters templates by targetGoal and search', async () => {
    const coach = await registerCoach(app);
    const exercise = await seedExercise();

    await app.inject({
      method: 'POST',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
      payload: templateBody(exercise.id, { name: 'Strength Base', targetGoal: 'strength' }),
    });
    await app.inject({
      method: 'POST',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
      payload: templateBody(exercise.id, { name: 'Hypertrophy Block', targetGoal: 'hypertrophy' }),
    });

    const filtered = await app.inject({
      method: 'GET',
      url: '/plan-templates?targetGoal=strength&search=Strength',
      headers: bearer(coach.accessToken),
    });

    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().items).toHaveLength(1);
    expect(filtered.json().items[0].name).toBe('Strength Base');
  });

  it('updates the template metadata fields one by one', async () => {
    const coach = await registerCoach(app);
    const exercise = await seedExercise();
    const created = await app.inject({
      method: 'POST',
      url: '/plan-templates',
      headers: bearer(coach.accessToken),
      payload: templateBody(exercise.id),
    });

    const updated = await app.inject({
      method: 'PATCH',
      url: `/plan-templates/${created.json().id}`,
      headers: bearer(coach.accessToken),
      payload: { weeks: 8, targetLevel: 'advanced', targetGoal: 'strength', description: 'Peaking block' },
    });

    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      weeks: 8,
      targetLevel: 'advanced',
      targetGoal: 'strength',
      description: 'Peaking block',
    });
  });
});
