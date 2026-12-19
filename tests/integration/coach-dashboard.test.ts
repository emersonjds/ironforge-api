import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assignedPlans, coachAthleteRelations, sessions } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

// 2026-06-09 23:45 in America/Sao_Paulo (a Tuesday), 2026-06-10 in UTC.
const NOW = new Date('2026-06-10T02:45:00Z');

async function seedAthlete(coachId: string, name: string) {
  const athlete = await registerAthlete(app, {
    email: `${name.toLowerCase()}@ironforge.test`,
    displayName: name,
  });
  await db
    .insert(coachAthleteRelations)
    .values({ coachId, athleteId: athlete.user.athleteId, status: 'active' });

  return athlete.user.athleteId;
}

async function seedSession(athleteId: string, endedAt: string | null, deleted = false) {
  await db.insert(sessions).values({
    athleteId,
    startedAt: new Date('2026-05-01T10:00:00Z'),
    endedAt: endedAt ? new Date(endedAt) : null,
    deletedAt: deleted ? new Date() : null,
  });
}

async function seedPlan(coachId: string, athleteId: string, startDate: string, name = 'Plan') {
  const [plan] = await db
    .insert(assignedPlans)
    .values({ coachId, athleteId, name, weeks: 4, startDate })
    .returning();

  return plan!;
}

async function getDashboard(accessToken: string, query = '') {
  return app.inject({ method: 'GET', url: `/coaches/me/dashboard${query}`, headers: bearer(accessToken) });
}

describe('coach dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts sessions ended today and this week in the coach time zone', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const ana = await seedAthlete(coachId, 'Ana');
    const bruno = await seedAthlete(coachId, 'Bruno');
    const carla = await seedAthlete(coachId, 'Carla');

    await seedSession(ana, '2026-06-10T02:30:00Z');
    await seedSession(ana, '2026-06-09T23:00:00Z');
    await seedSession(ana, null);
    await seedSession(ana, '2026-06-10T01:00:00Z', true);
    await seedSession(bruno, '2026-06-09T02:30:00Z');
    await seedSession(carla, '2026-06-07T15:00:00Z');

    const response = await getDashboard(coach.accessToken);

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.today).toEqual({ sessionsCompleted: 2, athletesTrained: 1 });
    expect(body.week.activeAthletes).toBe(3);
    expect(body.week.athletesTrained).toBe(2);
    expect(body.week.adherenceRate).toBeCloseTo(2 / 3);
    expect(body.attention.painFlags).toEqual([]);
  });

  it('answers zero adherence when the coach has no active athletes', async () => {
    const coach = await registerCoach(app);

    const response = await getDashboard(coach.accessToken);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      today: { sessionsCompleted: 0, athletesTrained: 0 },
      week: { activeAthletes: 0, athletesTrained: 0, adherenceRate: 0 },
      plansEnding: [],
      attention: { painFlags: [], inactiveAthletes: [] },
    });
  });

  it('lists active plans ending within the next 14 days', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const ana = await seedAthlete(coachId, 'Ana');
    const bruno = await seedAthlete(coachId, 'Bruno');

    const endingSoon = await seedPlan(coachId, ana, '2026-05-23', 'Hypertrophy');
    await seedPlan(coachId, bruno, '2026-06-02', 'Far away');
    await seedPlan(coachId, bruno, '2026-05-12', 'Already ended');

    const response = await getDashboard(coach.accessToken);

    expect(response.json().plansEnding).toEqual([
      {
        assignmentId: endingSoon.id,
        athleteId: ana,
        athleteName: 'Ana',
        planName: 'Hypertrophy',
        endDate: '2026-06-19',
      },
    ]);
  });

  it('lists athletes with an active plan and no session in the last 7 days, oldest first', async () => {
    const coach = await registerCoach(app);
    const coachId = coach.user.coachId;
    const ana = await seedAthlete(coachId, 'Ana');
    const bruno = await seedAthlete(coachId, 'Bruno');
    const carla = await seedAthlete(coachId, 'Carla');
    await seedAthlete(coachId, 'Davi');

    for (const athleteId of [ana, bruno, carla]) await seedPlan(coachId, athleteId, '2026-06-01');
    await seedSession(ana, '2026-06-08T12:00:00Z');
    await seedSession(bruno, '2026-05-20T12:00:00Z');

    const response = await getDashboard(coach.accessToken);

    expect(response.json().attention.inactiveAthletes).toEqual([
      { athleteId: carla, athleteName: 'Carla', lastSessionAt: null },
      { athleteId: bruno, athleteName: 'Bruno', lastSessionAt: '2026-05-20T12:00:00.000Z' },
    ]);
  });

  it("never shows another coach's athletes", async () => {
    const coachA = await registerCoach(app);
    const coachB = await registerCoach(app, { email: 'coach-b@ironforge.test', slug: 'coach-b' });
    const ana = await seedAthlete(coachA.user.coachId, 'Ana');
    await seedPlan(coachA.user.coachId, ana, '2026-05-23');
    await seedSession(ana, '2026-06-10T02:30:00Z');

    const response = await getDashboard(coachB.accessToken);

    expect(response.json()).toEqual({
      today: { sessionsCompleted: 0, athletesTrained: 0 },
      week: { activeAthletes: 0, athletesTrained: 0, adherenceRate: 0 },
      plansEnding: [],
      attention: { painFlags: [], inactiveAthletes: [] },
    });
  });

  it('rejects an athlete token', async () => {
    const athlete = await registerAthlete(app);

    const response = await getDashboard(athlete.accessToken);

    expect(response.statusCode).toBe(403);
  });

  it('rejects an unknown time zone', async () => {
    const coach = await registerCoach(app);

    const response = await getDashboard(coach.accessToken, '?tz=Mars/Olympus');

    expect(response.statusCode).toBe(422);
  });
});
