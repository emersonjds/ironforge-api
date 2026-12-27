import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assignedPlans,
  coachAthleteRelations,
  exercises,
  sessions,
  setLogs,
} from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

// 2026-06-09 23:45 in America/Sao_Paulo, 2026-06-10 in UTC.
const NOW = new Date('2026-06-10T02:45:00Z');

async function seedAthlete(coachId: string, name: string, phone: string | null = null) {
  const athlete = await registerAthlete(app, {
    email: `${name.toLowerCase()}@ironforge.test`,
    displayName: name,
  });
  await db
    .insert(coachAthleteRelations)
    .values({ coachId, athleteId: athlete.user.athleteId, status: 'active', phone });

  return athlete.user.athleteId;
}

async function seedSession(athleteId: string, endedAt: string | null) {
  const [session] = await db
    .insert(sessions)
    .values({
      athleteId,
      startedAt: new Date('2026-04-01T10:00:00Z'),
      endedAt: endedAt ? new Date(endedAt) : null,
    })
    .returning();

  return session!.id;
}

async function seedExercise(name: string) {
  const [exercise] = await db
    .insert(exercises)
    .values({ name, primaryMuscle: 'chest', equipment: 'barbell', movementPattern: 'push_h' })
    .returning();

  return exercise!.id;
}

async function seedSet(sessionId: string, exerciseId: string, weight: number, deleted = false) {
  await db.insert(setLogs).values({
    sessionId,
    exerciseId,
    setIndex: 1,
    weight,
    reps: 8,
    completedAt: new Date('2026-04-01T10:30:00Z'),
    deletedAt: deleted ? new Date() : null,
  });
}

async function seedPlan(coachId: string, athleteId: string, startDate: string) {
  await db.insert(assignedPlans).values({ coachId, athleteId, name: 'Plan', weeks: 4, startDate });
}

async function getRetention(accessToken: string, query = '') {
  return app.inject({ method: 'GET', url: `/coaches/me/retention${query}`, headers: bearer(accessToken) });
}

describe('coach retention radar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('flags inactive athletes by the chosen window, never trained first', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const ana = await seedAthlete(coachId, 'Ana');
    const bruno = await seedAthlete(coachId, 'Bruno');
    for (const athleteId of [ana, bruno]) await seedPlan(coachId, athleteId, '2026-06-01');
    await seedSession(ana, '2026-06-05T02:45:00Z');

    const byDefault = await getRetention(coach.accessToken);

    expect(byDefault.statusCode).toBe(200);
    expect(byDefault.json()).toEqual({
      inactiveDays: 7,
      items: [
        {
          athleteId: bruno,
          athleteName: 'Bruno',
          phone: null,
          lastSessionAt: null,
          reasons: [{ type: 'inactive', days: null }],
        },
      ],
    });

    const shortWindow = await getRetention(coach.accessToken, '?inactiveDays=3');

    expect(shortWindow.json()).toEqual({
      inactiveDays: 3,
      items: [
        {
          athleteId: bruno,
          athleteName: 'Bruno',
          phone: null,
          lastSessionAt: null,
          reasons: [{ type: 'inactive', days: null }],
        },
        {
          athleteId: ana,
          athleteName: 'Ana',
          phone: null,
          lastSessionAt: '2026-06-05T02:45:00.000Z',
          reasons: [{ type: 'inactive', days: 5 }],
        },
      ],
    });
  });

  it('flags exercises whose recent top weight did not beat the previous window, heaviest two', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const ana = await seedAthlete(coachId, 'Ana');
    await seedPlan(coachId, ana, '2026-06-01');
    const bench = await seedExercise('Bench Press');
    const row = await seedExercise('Barbell Row');
    const curl = await seedExercise('Biceps Curl');
    const squat = await seedExercise('Back Squat');
    const deadlift = await seedExercise('Deadlift');

    const earlier = await seedSession(ana, '2026-05-10T12:00:00Z');
    await seedSet(earlier, bench, 100);
    await seedSet(earlier, row, 60);
    await seedSet(earlier, curl, 20);
    await seedSet(earlier, squat, 110);
    await seedSet(earlier, deadlift, 140);

    const recentDates = ['2026-05-25T12:00:00Z', '2026-06-01T12:00:00Z', '2026-06-08T12:00:00Z'];
    for (const [index, endedAt] of recentDates.entries()) {
      const sessionId = await seedSession(ana, endedAt);
      await seedSet(sessionId, bench, index === 1 ? 95 : 100);
      await seedSet(sessionId, bench, 130, true);
      await seedSet(sessionId, row, 60);
      await seedSet(sessionId, curl, 20);
      await seedSet(sessionId, squat, 120);
      if (index > 0) await seedSet(sessionId, deadlift, 100);
    }
    const unfinished = await seedSession(ana, null);
    await seedSet(unfinished, deadlift, 100);

    const response = await getRetention(coach.accessToken);

    expect(response.json().items).toEqual([
      {
        athleteId: ana,
        athleteName: 'Ana',
        phone: null,
        lastSessionAt: '2026-06-08T12:00:00.000Z',
        reasons: [
          { type: 'load_stalled', exerciseId: bench, exerciseName: 'Bench Press', topWeight: 100 },
          { type: 'load_stalled', exerciseId: row, exerciseName: 'Barbell Row', topWeight: 60 },
        ],
      },
    ]);
  });

  it('does not flag bodyweight exercises, whose load is always zero', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const ana = await seedAthlete(coachId, 'Ana');
    await seedPlan(coachId, ana, '2026-06-01');
    const pullUp = await seedExercise('Pull Up');
    for (const day of ['2026-05-10', '2026-05-25', '2026-06-01', '2026-06-08']) {
      await seedSet(await seedSession(ana, `${day}T12:00:00Z`), pullUp, 0);
    }

    expect((await getRetention(coach.accessToken)).json().items).toEqual([]);
  });

  it('flags plans ending in 14 days and groups every reason of an athlete in one item', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const bruno = await seedAthlete(coachId, 'Bruno');
    const carla = await seedAthlete(coachId, 'Carla');
    const davi = await seedAthlete(coachId, 'Davi');
    await seedPlan(coachId, bruno, '2026-05-23');
    await seedPlan(coachId, carla, '2026-05-23');
    await seedPlan(coachId, davi, '2026-06-01');
    await seedSession(carla, '2026-06-08T12:00:00Z');
    await seedSession(davi, '2026-06-08T12:00:00Z');

    const response = await getRetention(coach.accessToken);

    expect(response.json().items).toEqual([
      {
        athleteId: bruno,
        athleteName: 'Bruno',
        phone: null,
        lastSessionAt: null,
        reasons: [
          { type: 'inactive', days: null },
          { type: 'plan_ending', endDate: '2026-06-19' },
        ],
      },
      {
        athleteId: carla,
        athleteName: 'Carla',
        phone: null,
        lastSessionAt: '2026-06-08T12:00:00.000Z',
        reasons: [{ type: 'plan_ending', endDate: '2026-06-19' }],
      },
    ]);
  });

  it('carries the phone the coach keeps for the athlete', async () => {
    const coach = await registerCoach(app);
    const ana = await seedAthlete(coach.user.coachId, 'Ana', '5511987654321');
    await seedPlan(coach.user.coachId, ana, '2026-06-01');

    const response = await getRetention(coach.accessToken);

    expect(response.json().items).toEqual([
      {
        athleteId: ana,
        athleteName: 'Ana',
        phone: '5511987654321',
        lastSessionAt: null,
        reasons: [{ type: 'inactive', days: null }],
      },
    ]);
  });

  it("never shows another coach's athletes", async () => {
    const coachA = await registerCoach(app);
    const coachB = await registerCoach(app, { email: 'coach-b@ironforge.test', slug: 'coach-b' });
    const ana = await seedAthlete(coachA.user.coachId, 'Ana');
    await seedPlan(coachA.user.coachId, ana, '2026-05-23');

    const response = await getRetention(coachB.accessToken);

    expect(response.json()).toEqual({ inactiveDays: 7, items: [] });
  });

  it('rejects an athlete token', async () => {
    const athlete = await registerAthlete(app);

    const response = await getRetention(athlete.accessToken);

    expect(response.statusCode).toBe(403);
  });

  it('rejects a window shorter than 3 days', async () => {
    const coach = await registerCoach(app);

    const response = await getRetention(coach.accessToken, '?inactiveDays=2');

    expect(response.statusCode).toBe(422);
  });
});
