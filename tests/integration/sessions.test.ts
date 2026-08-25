import { describe, expect, it } from 'vitest';
import {
  assignedPlans,
  coachAthleteRelations,
  exercises,
} from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function seedExercise(name = 'Barbell Bench Press') {
  const [row] = await db
    .insert(exercises)
    .values({ name, primaryMuscle: 'chest', equipment: 'barbell', movementPattern: 'push_h' })
    .returning();

  return row!;
}

async function linkCoachAthlete(coachId: string, athleteId: string) {
  await db.insert(coachAthleteRelations).values({ coachId, athleteId, status: 'active' });
}

function logSetPayload(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    setIndex: 0,
    weight: 100,
    reps: 8,
    completedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('sessions', () => {
  it('runs the full cycle: start a session, log a set, and end it', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    expect(start.statusCode).toBe(201);
    const sessionId = start.json().id;

    const set = await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id }),
    });
    expect(set.statusCode).toBe(201);

    const end = await app.inject({
      method: 'PATCH',
      url: `/sessions/${sessionId}`,
      headers: bearer(athlete.accessToken),
      payload: { endedAt: new Date().toISOString(), perceivedFatigue: 7 },
    });
    expect(end.statusCode).toBe(200);
    expect(end.json()).toMatchObject({ perceivedFatigue: 7, version: 2 });

    const detail = await app.inject({
      method: 'GET',
      url: `/sessions/${sessionId}`,
      headers: bearer(athlete.accessToken),
    });
    expect(detail.json().sets).toHaveLength(1);
  });

  it('rejects starting a session with an assigned plan that belongs to another athlete', async () => {
    const athlete = await registerAthlete(app);
    const otherAthlete = await registerAthlete(app, { email: 'other-athlete@ironforge.test' });
    const [plan] = await db
      .insert(assignedPlans)
      .values({ athleteId: otherAthlete.user.athleteId, name: 'Plan X', weeks: 4, startDate: '2026-01-01' })
      .returning();

    const response = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString(), assignedPlanId: plan!.id },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ASSIGNMENT_NOT_FOUND');
  });

  it('creates a load history entry from a working set but not from a warmup set', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, type: 'warmup', weight: 40, setIndex: 0 }),
    });
    await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, type: 'working', weight: 100, setIndex: 1 }),
    });

    const history = await app.inject({
      method: 'GET',
      url: `/load-history?exerciseId=${exercise.id}`,
      headers: bearer(athlete.accessToken),
    });

    expect(history.statusCode).toBe(200);
    expect(history.json()).toHaveLength(1);
    expect(history.json()[0]).toMatchObject({ weight: 100, reps: 8 });
  });

  it('is idempotent when logging a set with a client-supplied id twice', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;
    const clientId = '11111111-1111-4111-8111-111111111111';

    const first = await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ id: clientId, exerciseId: exercise.id }),
    });
    const second = await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ id: clientId, exerciseId: exercise.id }),
    });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.json().id).toBe(first.json().id);

    const detail = await app.inject({
      method: 'GET',
      url: `/sessions/${sessionId}`,
      headers: bearer(athlete.accessToken),
    });
    expect(detail.json().sets).toHaveLength(1);
  });

  it('returns 409, not 500, when a client-supplied set id collides with one under another session', async () => {
    const athleteA = await registerAthlete(app, { email: 'set-owner@ironforge.test' });
    const athleteB = await registerAthlete(app, { email: 'set-other@ironforge.test' });
    const exercise = await seedExercise();

    const startA = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athleteA.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const startB = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athleteB.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const clientId = '22222222-2222-4222-8222-222222222222';

    const setA = await app.inject({
      method: 'POST',
      url: `/sessions/${startA.json().id}/sets`,
      headers: bearer(athleteA.accessToken),
      payload: logSetPayload({ id: clientId, exerciseId: exercise.id }),
    });
    expect(setA.statusCode).toBe(201);

    const setBAttempt = await app.inject({
      method: 'POST',
      url: `/sessions/${startB.json().id}/sets`,
      headers: bearer(athleteB.accessToken),
      payload: logSetPayload({ id: clientId, exerciseId: exercise.id }),
    });

    expect(setBAttempt.statusCode).toBe(409);
    expect(setBAttempt.json().error.code).toBe('SET_ALREADY_EXISTS');
  });

  it('preserves the original weight only on the first correction', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    const set = await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, weight: 100 }),
    });
    const setId = set.json().id;

    const firstCorrection = await app.inject({
      method: 'PATCH',
      url: `/sets/${setId}`,
      headers: bearer(athlete.accessToken),
      payload: { weight: 105 },
    });
    expect(firstCorrection.json()).toMatchObject({ weight: 105, originalWeight: 100 });

    const secondCorrection = await app.inject({
      method: 'PATCH',
      url: `/sets/${setId}`,
      headers: bearer(athlete.accessToken),
      payload: { weight: 110 },
    });
    expect(secondCorrection.json()).toMatchObject({ weight: 110, originalWeight: 100 });

    const history = await app.inject({
      method: 'GET',
      url: `/load-history?exerciseId=${exercise.id}`,
      headers: bearer(athlete.accessToken),
    });
    expect(history.json()[0]).toMatchObject({ weight: 110 });
  });

  it('soft deletes a set and invalidates its load history entry', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    const set = await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id }),
    });

    const remove = await app.inject({
      method: 'DELETE',
      url: `/sets/${set.json().id}`,
      headers: bearer(athlete.accessToken),
    });
    expect(remove.statusCode).toBe(204);

    const history = await app.inject({
      method: 'GET',
      url: `/load-history?exerciseId=${exercise.id}`,
      headers: bearer(athlete.accessToken),
    });
    expect(history.json()).toHaveLength(0);
  });

  it('never leaks a session to another athlete or an unrelated coach', async () => {
    const athleteA = await registerAthlete(app, { email: 'athlete-a@ironforge.test' });
    const athleteB = await registerAthlete(app, { email: 'athlete-b@ironforge.test' });
    const unrelatedCoach = await registerCoach(app, { email: 'coach-x@ironforge.test', slug: 'coach-x' });

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athleteA.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    const asAthleteB = await app.inject({
      method: 'GET',
      url: `/sessions/${sessionId}`,
      headers: bearer(athleteB.accessToken),
    });
    expect(asAthleteB.statusCode).toBe(404);
    expect(asAthleteB.json().error.code).toBe('SESSION_NOT_FOUND');

    const asUnrelatedCoach = await app.inject({
      method: 'GET',
      url: `/sessions/${sessionId}`,
      headers: bearer(unrelatedCoach.accessToken),
    });
    expect(asUnrelatedCoach.statusCode).toBe(404);
    expect(asUnrelatedCoach.json().error.code).toBe('SESSION_NOT_FOUND');
  });

  it('lets a coach read a session belonging to their own athlete', async () => {
    const coach = await registerCoach(app, { email: 'coach-y@ironforge.test', slug: 'coach-y' });
    const athlete = await registerAthlete(app, { email: 'athlete-y@ironforge.test' });
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    const detail = await app.inject({
      method: 'GET',
      url: `/sessions/${sessionId}`,
      headers: bearer(coach.accessToken),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().id).toBe(sessionId);

    const list = await app.inject({
      method: 'GET',
      url: `/sessions?athleteId=${athlete.user.athleteId}`,
      headers: bearer(coach.accessToken),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);

    const withoutAthleteId = await app.inject({
      method: 'GET',
      url: '/sessions',
      headers: bearer(coach.accessToken),
    });
    expect(withoutAthleteId.statusCode).toBe(400);
  });

  it('picks the personal record by weight, tie-broken by reps', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, weight: 100, reps: 5, setIndex: 0 }),
    });
    await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, weight: 100, reps: 8, setIndex: 1 }),
    });
    await app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, weight: 90, reps: 12, setIndex: 2 }),
    });

    const records = await app.inject({
      method: 'GET',
      url: '/load-history/personal-records',
      headers: bearer(athlete.accessToken),
    });

    expect(records.statusCode).toBe(200);
    expect(records.json()).toEqual([
      expect.objectContaining({ exerciseId: exercise.id, weight: 100, reps: 8 }),
    ]);
  });
});
