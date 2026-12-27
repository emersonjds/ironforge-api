import { describe, expect, it } from 'vitest';
import { assignedPlans, coachAthleteRelations, exercises } from '../../src/shared/db/schema/index.js';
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

  it('accepts a bodyweight set at zero load and rejects loads the column cannot hold', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();
    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const logSet = (overrides: Partial<Record<string, unknown>>) =>
      app.inject({
        method: 'POST',
        url: `/sessions/${start.json().id}/sets`,
        headers: bearer(athlete.accessToken),
        payload: logSetPayload({ exerciseId: exercise.id, ...overrides }),
      });

    const bodyweight = await logSet({ weight: 0 });
    expect(bodyweight.statusCode).toBe(201);
    expect(bodyweight.json()).toMatchObject({ weight: 0, reps: 8 });

    const loaded = await logSet({ weight: 10, setIndex: 1 });
    const corrected = await app.inject({
      method: 'PATCH',
      url: `/sets/${loaded.json().id}`,
      headers: bearer(athlete.accessToken),
      payload: { weight: 0 },
    });
    expect(corrected.statusCode).toBe(200);
    expect(corrected.json()).toMatchObject({ weight: 0, originalWeight: 10 });

    expect((await logSet({ weight: -1, setIndex: 2 })).statusCode).toBe(422);
    expect((await logSet({ weight: 10_000, setIndex: 2 })).statusCode).toBe(422);
    expect((await logSet({ reps: 0, setIndex: 2 })).statusCode).toBe(422);
  });

  it('corrects reps and rir without touching the weight', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();
    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const set = await app.inject({
      method: 'POST',
      url: `/sessions/${start.json().id}/sets`,
      headers: bearer(athlete.accessToken),
      payload: logSetPayload({ exerciseId: exercise.id, weight: 100 }),
    });

    const corrected = await app.inject({
      method: 'PATCH',
      url: `/sets/${set.json().id}`,
      headers: bearer(athlete.accessToken),
      payload: { reps: 3, rir: 0 },
    });

    expect(corrected.statusCode).toBe(200);
    expect(corrected.json()).toMatchObject({ weight: 100, reps: 3, rir: 0 });
  });

  it('answers 404 for sessions and sets the athlete does not own', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();
    const missingId = '00000000-0000-4000-8000-000000000000';
    const headers = bearer(athlete.accessToken);

    const responses = await Promise.all([
      app.inject({ method: 'GET', url: `/sessions/${missingId}`, headers }),
      app.inject({
        method: 'PATCH',
        url: `/sessions/${missingId}`,
        headers,
        payload: { endedAt: new Date().toISOString() },
      }),
      app.inject({
        method: 'POST',
        url: `/sessions/${missingId}/sets`,
        headers,
        payload: logSetPayload({ exerciseId: exercise.id }),
      }),
      app.inject({ method: 'PATCH', url: `/sets/${missingId}`, headers, payload: { reps: 5 } }),
    ]);

    expect(responses.map((response) => response.statusCode)).toEqual([404, 404, 404, 404]);
    expect(responses.map((response) => response.json().error.code)).toEqual([
      'SESSION_NOT_FOUND',
      'SESSION_NOT_FOUND',
      'SESSION_NOT_FOUND',
      'SET_NOT_FOUND',
    ]);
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

  it('lists each session with its count of non-deleted sets', async () => {
    const coach = await registerCoach(app, { email: 'coach-count@ironforge.test', slug: 'coach-count' });
    const athlete = await registerAthlete(app, { email: 'athlete-count@ironforge.test' });
    const unrelatedCoach = await registerCoach(app, {
      email: 'coach-count-x@ironforge.test',
      slug: 'coach-count-x',
    });
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();

    const startSession = async (startedAt: string) => {
      const start = await app.inject({
        method: 'POST',
        url: '/sessions',
        headers: bearer(athlete.accessToken),
        payload: { startedAt },
      });
      return start.json().id as string;
    };

    const logSets = async (sessionId: string, count: number) => {
      const setIds: string[] = [];
      for (let setIndex = 0; setIndex < count; setIndex += 1) {
        const set = await app.inject({
          method: 'POST',
          url: `/sessions/${sessionId}/sets`,
          headers: bearer(athlete.accessToken),
          payload: logSetPayload({ exerciseId: exercise.id, setIndex }),
        });
        setIds.push(set.json().id);
      }
      return setIds;
    };

    const threeSetsSession = await startSession('2026-03-03T10:00:00.000Z');
    await logSets(threeSetsSession, 3);

    const withDeletedSetSession = await startSession('2026-03-02T10:00:00.000Z');
    const [deletedSetId] = await logSets(withDeletedSetSession, 2);
    await app.inject({
      method: 'DELETE',
      url: `/sets/${deletedSetId}`,
      headers: bearer(athlete.accessToken),
    });

    const emptySession = await startSession('2026-03-01T10:00:00.000Z');

    const expectedCounts = [
      { id: threeSetsSession, setCount: 3 },
      { id: withDeletedSetSession, setCount: 1 },
      { id: emptySession, setCount: 0 },
    ];

    const asCoach = await app.inject({
      method: 'GET',
      url: `/sessions?athleteId=${athlete.user.athleteId}`,
      headers: bearer(coach.accessToken),
    });
    expect(asCoach.statusCode).toBe(200);
    expect(asCoach.json().items).toMatchObject(expectedCounts);

    const asAthlete = await app.inject({
      method: 'GET',
      url: '/sessions',
      headers: bearer(athlete.accessToken),
    });
    expect(asAthlete.json().items).toMatchObject(expectedCounts);

    const asUnrelatedCoach = await app.inject({
      method: 'GET',
      url: `/sessions?athleteId=${athlete.user.athleteId}`,
      headers: bearer(unrelatedCoach.accessToken),
    });
    expect(asUnrelatedCoach.statusCode).toBe(404);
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

  async function logSetFor(
    accessToken: string,
    exerciseId: string,
    overrides: Partial<Record<string, unknown>> = {},
  ) {
    const start = await app.inject({
      method: 'POST',
      url: '/sessions',
      headers: bearer(accessToken),
      payload: { startedAt: new Date().toISOString() },
    });
    const sessionId = start.json().id;

    return app.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/sets`,
      headers: bearer(accessToken),
      payload: logSetPayload({ exerciseId, setIndex: 0, ...overrides }),
    });
  }

  it('lists load history across every exercise when exerciseId is omitted', async () => {
    const athlete = await registerAthlete(app);
    const bench = await seedExercise('Bench Press');
    const squat = await seedExercise('Squat');

    await logSetFor(athlete.accessToken, bench.id, { weight: 100, reps: 8 });
    await logSetFor(athlete.accessToken, squat.id, { weight: 140, reps: 5 });

    const history = await app.inject({
      method: 'GET',
      url: '/load-history',
      headers: bearer(athlete.accessToken),
    });

    expect(history.statusCode).toBe(200);
    expect(history.json()).toHaveLength(2);
    expect(
      history
        .json()
        .map((entry: { exerciseId: string }) => entry.exerciseId)
        .sort(),
    ).toEqual([bench.id, squat.id].sort());
  });

  it('keeps filtering by a single exercise when exerciseId is passed', async () => {
    const athlete = await registerAthlete(app);
    const bench = await seedExercise('Bench Press');
    const squat = await seedExercise('Squat');

    await logSetFor(athlete.accessToken, bench.id, { weight: 100, reps: 8 });
    await logSetFor(athlete.accessToken, squat.id, { weight: 140, reps: 5 });

    const history = await app.inject({
      method: 'GET',
      url: `/load-history?exerciseId=${bench.id}`,
      headers: bearer(athlete.accessToken),
    });

    expect(history.statusCode).toBe(200);
    expect(history.json()).toEqual([expect.objectContaining({ exerciseId: bench.id, weight: 100 })]);
  });

  it('never leaks one athlete load history to another athlete', async () => {
    const athleteA = await registerAthlete(app, { email: 'history-a@ironforge.test' });
    const athleteB = await registerAthlete(app, { email: 'history-b@ironforge.test' });
    const exercise = await seedExercise();

    await logSetFor(athleteA.accessToken, exercise.id, { weight: 100, reps: 8 });
    await logSetFor(athleteB.accessToken, exercise.id, { weight: 60, reps: 12 });

    const asAthleteB = await app.inject({
      method: 'GET',
      url: '/load-history',
      headers: bearer(athleteB.accessToken),
    });

    expect(asAthleteB.statusCode).toBe(200);
    expect(asAthleteB.json()).toEqual([expect.objectContaining({ weight: 60, reps: 12 })]);
  });

  it('returns 404, not 403, when a coach without an active relation requests load history', async () => {
    const athlete = await registerAthlete(app, { email: 'unrelated-athlete@ironforge.test' });
    const unrelatedCoach = await registerCoach(app, { email: 'coach-z@ironforge.test', slug: 'coach-z' });

    const history = await app.inject({
      method: 'GET',
      url: `/load-history?athleteId=${athlete.user.athleteId}`,
      headers: bearer(unrelatedCoach.accessToken),
    });

    expect(history.statusCode).toBe(404);
    expect(history.json().error.code).toBe('ATHLETE_NOT_FOUND');

    const summary = await app.inject({
      method: 'GET',
      url: `/load-history/summary?athleteId=${athlete.user.athleteId}`,
      headers: bearer(unrelatedCoach.accessToken),
    });

    expect(summary.statusCode).toBe(404);
    expect(summary.json().error.code).toBe('ATHLETE_NOT_FOUND');
  });

  it('rejects a load-history limit above the pagination cap', async () => {
    const athlete = await registerAthlete(app);

    const response = await app.inject({
      method: 'GET',
      url: '/load-history?limit=201',
      headers: bearer(athlete.accessToken),
    });

    expect(response.statusCode).toBe(422);
  });

  it('aggregates weekly volume and top load in the database for the summary', async () => {
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();

    const olderWeek = '2026-01-05T12:00:00.000Z';
    const newerWeek = '2026-01-19T12:00:00.000Z';

    await logSetFor(athlete.accessToken, exercise.id, { weight: 100, reps: 5, completedAt: olderWeek });
    await logSetFor(athlete.accessToken, exercise.id, { weight: 80, reps: 10, completedAt: olderWeek });
    await logSetFor(athlete.accessToken, exercise.id, { weight: 120, reps: 3, completedAt: newerWeek });

    const summary = await app.inject({
      method: 'GET',
      url: '/load-history/summary',
      headers: bearer(athlete.accessToken),
    });

    expect(summary.statusCode).toBe(200);
    expect(summary.json().weeks).toEqual([
      expect.objectContaining({ totalVolume: 1300, maxWeight: 100 }),
      expect.objectContaining({ totalVolume: 360, maxWeight: 120 }),
    ]);
  });

  it('filters sessions by date range and personal records by exercise', async () => {
    const athlete = await registerAthlete(app);
    const bench = await seedExercise('Bench Press');
    const squat = await seedExercise('Back Squat');
    await logSetFor(athlete.accessToken, bench.id, { weight: 80, reps: 5 });
    await logSetFor(athlete.accessToken, squat.id, { weight: 120, reps: 5 });
    const get = (url: string) => app.inject({ method: 'GET', url, headers: bearer(athlete.accessToken) });

    const inRange = await get('/sessions?from=2020-01-01T00:00:00Z&to=2100-01-01T00:00:00Z');
    const future = await get('/sessions?from=2100-01-01T00:00:00Z');
    const benchRecords = await get(`/load-history/personal-records?exerciseId=${bench.id}`);

    expect(inRange.json().items).toHaveLength(2);
    expect(future.json().items).toEqual([]);
    expect(benchRecords.json()).toEqual([expect.objectContaining({ exerciseId: bench.id, weight: 80 })]);
  });
});
