import { describe, expect, it } from 'vitest';
import { coachAthleteRelations, exercises } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function seedExercise(name = 'Barbell Bench Press') {
  const [row] = await db
    .insert(exercises)
    .values({ name, primaryMuscle: 'chest', equipment: 'barbell', movementPattern: 'push_h' })
    .returning();

  return row!;
}

async function pair(coachEmail: string, athleteEmail: string, slug: string) {
  const coach = await registerCoach(app, { email: coachEmail, slug });
  const athlete = await registerAthlete(app, { email: athleteEmail });

  await db
    .insert(coachAthleteRelations)
    .values({ coachId: coach.user.coachId, athleteId: athlete.user.athleteId, status: 'active' });

  return { coach, athlete };
}

async function runSession(accessToken: string, exerciseId: string) {
  const start = await app.inject({
    method: 'POST',
    url: '/sessions',
    headers: bearer(accessToken),
    payload: { startedAt: new Date().toISOString() },
  });
  const sessionId = start.json().id as string;

  await app.inject({
    method: 'POST',
    url: `/sessions/${sessionId}/sets`,
    headers: bearer(accessToken),
    payload: { exerciseId, setIndex: 0, weight: 80, reps: 8, completedAt: new Date().toISOString() },
  });

  return sessionId;
}

function endSession(accessToken: string, sessionId: string, notes?: string) {
  return app.inject({
    method: 'PATCH',
    url: `/sessions/${sessionId}`,
    headers: bearer(accessToken),
    payload: { endedAt: new Date().toISOString(), ...(notes ? { notes } : {}) },
  });
}

function feed(accessToken: string, query = '') {
  return app.inject({ method: 'GET', url: `/notifications${query}`, headers: bearer(accessToken) });
}

describe('notifications', () => {
  it('notifies the coach when the athlete ends a workout, carrying the note', async () => {
    const { coach, athlete } = await pair('c1@ironforge.test', 'a1@ironforge.test', 'coach-1');
    const exercise = await seedExercise();

    const sessionId = await runSession(athlete.accessToken, exercise.id);
    const ended = await endSession(athlete.accessToken, sessionId, 'Peito travou na terceira');

    expect(ended.statusCode).toBe(200);

    const response = await feed(coach.accessToken);
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.unreadCount).toBe(1);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      type: 'session_completed',
      athleteId: athlete.user.athleteId,
      sessionId,
      sessionNotes: 'Peito travou na terceira',
      readAt: null,
    });
    expect(body.items[0].athleteName).toBe('Athlete Test');
  });

  it('does not duplicate the notification when the athlete patches an ended session again', async () => {
    const { coach, athlete } = await pair('c2@ironforge.test', 'a2@ironforge.test', 'coach-2');
    const exercise = await seedExercise('Squat');

    const sessionId = await runSession(athlete.accessToken, exercise.id);
    await endSession(athlete.accessToken, sessionId);
    await endSession(athlete.accessToken, sessionId, 'Corrigindo a observacao');

    const body = (await feed(coach.accessToken)).json();

    expect(body.total).toBe(1);
    expect(body.unreadCount).toBe(1);
  });

  it('creates nothing when the athlete has no active coach', async () => {
    const coach = await registerCoach(app, { email: 'c3@ironforge.test', slug: 'coach-3' });
    const athlete = await registerAthlete(app, { email: 'a3@ironforge.test' });
    const exercise = await seedExercise('Deadlift');

    const sessionId = await runSession(athlete.accessToken, exercise.id);
    const ended = await endSession(athlete.accessToken, sessionId);

    expect(ended.statusCode).toBe(200);
    expect((await feed(coach.accessToken)).json().total).toBe(0);
  });

  it("never leaks another coach's notification", async () => {
    const { athlete } = await pair('c4@ironforge.test', 'a4@ironforge.test', 'coach-4');
    const outsider = await registerCoach(app, { email: 'c5@ironforge.test', slug: 'coach-5' });
    const exercise = await seedExercise('Row');

    await endSession(athlete.accessToken, await runSession(athlete.accessToken, exercise.id));

    expect((await feed(outsider.accessToken)).json().total).toBe(0);
  });

  it('marks everything read and clears the unread count', async () => {
    const { coach, athlete } = await pair('c6@ironforge.test', 'a6@ironforge.test', 'coach-6');
    const exercise = await seedExercise('Press');

    await endSession(athlete.accessToken, await runSession(athlete.accessToken, exercise.id));

    const read = await app.inject({
      method: 'POST',
      url: '/notifications/read',
      headers: bearer(coach.accessToken),
      payload: {},
    });

    expect(read.statusCode).toBe(200);
    expect(read.json().updated).toBe(1);

    const body = (await feed(coach.accessToken)).json();

    expect(body.unreadCount).toBe(0);
    expect(body.items[0].readAt).not.toBeNull();
    expect((await feed(coach.accessToken, '?unreadOnly=true')).json().total).toBe(0);
  });

  it("answers 404 when a coach tries to read another coach's notification", async () => {
    const { coach, athlete } = await pair('c7@ironforge.test', 'a7@ironforge.test', 'coach-7');
    const outsider = await registerCoach(app, { email: 'c8@ironforge.test', slug: 'coach-8' });
    const exercise = await seedExercise('Curl');

    await endSession(athlete.accessToken, await runSession(athlete.accessToken, exercise.id));

    const target = (await feed(coach.accessToken)).json().items[0].id as string;
    const response = await app.inject({
      method: 'POST',
      url: '/notifications/read',
      headers: bearer(outsider.accessToken),
      payload: { ids: [target] },
    });

    expect(response.statusCode).toBe(404);
  });

  it('rejects an athlete asking for the coach feed', async () => {
    const { athlete } = await pair('c9@ironforge.test', 'a9@ironforge.test', 'coach-9');

    expect((await feed(athlete.accessToken)).statusCode).toBe(403);
  });
});
