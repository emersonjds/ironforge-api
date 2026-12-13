import { describe, expect, it } from 'vitest';
import { coachAthleteRelations, exercises } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function seedExercise() {
  const [row] = await db
    .insert(exercises)
    .values({
      name: 'Barbell Squat',
      primaryMuscle: 'quads',
      equipment: 'barbell',
      movementPattern: 'squat',
    })
    .returning();

  return row!;
}

async function activateAthlete(coachId: string, athleteId: string) {
  await db.insert(coachAthleteRelations).values({ coachId, athleteId, status: 'active' });
}

function dayPayload(exerciseId: string) {
  return {
    slotLabel: 'A',
    slotIndex: 0,
    name: 'Leg Day',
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
  };
}

async function createTemplate(coachToken: string, exerciseId: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/plan-templates',
    headers: bearer(coachToken),
    payload: { name: 'Leg Block', weeks: 4, days: [dayPayload(exerciseId)] },
  });

  return response.json() as { id: string; days: Array<{ id: string; exercises: Array<{ id: string }> }> };
}

describe('assignments', () => {
  it('rejects an unauthenticated request', async () => {
    const response = await app.inject({ method: 'GET', url: '/assignments' });

    expect(response.statusCode).toBe(401);
  });

  it('assigns a template to an athlete as a frozen snapshot with new ids', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const response = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });

    expect(response.statusCode).toBe(201);
    const assignment = response.json();

    expect(assignment.athleteId).toBe(athlete.user.athleteId);
    expect(assignment.templateId).toBe(template.id);
    expect(assignment.status).toBe('active');
    expect(assignment.version).toBe(1);
    expect(assignment.days[0].id).not.toBe(template.days[0]!.id);
    expect(assignment.days[0].exercises[0].id).not.toBe(template.days[0]!.exercises[0]!.id);
  });

  it('returns ATHLETE_NOT_FOUND when the athlete does not belong to the coach', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const response = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ATHLETE_NOT_FOUND');
  });

  it('returns 404 assigning a template owned by another coach', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, {
      email: 'other@ironforge.test',
      slug: 'other-coach',
    });
    const athlete = await registerAthlete(app);
    await activateAthlete(otherCoach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const response = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(otherCoach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('PLAN_TEMPLATE_NOT_FOUND');
  });

  it('never lets a template edit made after assignment reach the assignment', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const assignResponse = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });
    const assignmentId = assignResponse.json().id as string;

    await app.inject({
      method: 'PATCH',
      url: `/plan-templates/${template.id}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Renamed After Assign', days: [] },
    });

    const assignmentAfter = await app.inject({
      method: 'GET',
      url: `/assignments/${assignmentId}`,
      headers: bearer(coach.accessToken),
    });

    expect(assignmentAfter.json().name).toBe('Leg Block');
    expect(assignmentAfter.json().days).toHaveLength(1);
  });

  it('bulk-assigns to many athletes in a single call', async () => {
    const coach = await registerCoach(app);
    const athleteA = await registerAthlete(app, { email: 'bulk-a@ironforge.test' });
    const athleteB = await registerAthlete(app, { email: 'bulk-b@ironforge.test' });
    await activateAthlete(coach.user.coachId, athleteA.user.athleteId);
    await activateAthlete(coach.user.coachId, athleteB.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const response = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/bulk-assign`,
      headers: bearer(coach.accessToken),
      payload: {
        athleteIds: [athleteA.user.athleteId, athleteB.user.athleteId],
        startDate: '2026-09-01',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().items).toHaveLength(2);
  });

  it('bulk-assign is all-or-nothing when one athlete id is invalid', async () => {
    const coach = await registerCoach(app);
    const athleteA = await registerAthlete(app, { email: 'valid@ironforge.test' });
    const strangerAthlete = await registerAthlete(app, { email: 'stranger@ironforge.test' });
    await activateAthlete(coach.user.coachId, athleteA.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const response = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/bulk-assign`,
      headers: bearer(coach.accessToken),
      payload: {
        athleteIds: [athleteA.user.athleteId, strangerAthlete.user.athleteId],
        startDate: '2026-09-01',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_ATHLETES');
    expect(response.json().error.details.athleteIds).toContain(strangerAthlete.user.athleteId);

    const list = await app.inject({
      method: 'GET',
      url: '/assignments',
      headers: bearer(coach.accessToken),
    });

    expect(list.json().items).toHaveLength(0);
  });

  it('lets an athlete see only their own assignment, and a coach only their athletes', async () => {
    const coach = await registerCoach(app);
    const athleteA = await registerAthlete(app, { email: 'iso-a@ironforge.test' });
    const athleteB = await registerAthlete(app, { email: 'iso-b@ironforge.test' });
    await activateAthlete(coach.user.coachId, athleteA.user.athleteId);
    await activateAthlete(coach.user.coachId, athleteB.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const assignA = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athleteA.user.athleteId, startDate: '2026-09-01' },
    });
    const assignB = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athleteB.user.athleteId, startDate: '2026-09-01' },
    });

    const athleteAList = await app.inject({
      method: 'GET',
      url: '/assignments',
      headers: bearer(athleteA.accessToken),
    });

    expect(athleteAList.json().items).toHaveLength(1);
    expect(athleteAList.json().items[0].id).toBe(assignA.json().id);

    const athleteAForeignGet = await app.inject({
      method: 'GET',
      url: `/assignments/${assignB.json().id}`,
      headers: bearer(athleteA.accessToken),
    });

    expect(athleteAForeignGet.statusCode).toBe(404);
    expect(athleteAForeignGet.json().error.code).toBe('ASSIGNMENT_NOT_FOUND');

    const coachList = await app.inject({
      method: 'GET',
      url: '/assignments',
      headers: bearer(coach.accessToken),
    });

    expect(coachList.json().items).toHaveLength(2);
  });

  describe('week visibility for the athlete', () => {
    const WEEK_CONFIGS = [1, 2, 3, 4].map((weekNumber) => ({ weekNumber }));

    async function assignInSecondWeek(weekVisibility: 'current_only' | 'current_and_next' | 'all') {
      const coach = await registerCoach(app);
      const athlete = await registerAthlete(app, { email: 'visibility@ironforge.test' });
      await activateAthlete(coach.user.coachId, athlete.user.athleteId);
      const exercise = await seedExercise();
      const template = await createTemplate(coach.accessToken, exercise.id);
      const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);

      const assigned = await app.inject({
        method: 'POST',
        url: `/plan-templates/${template.id}/assign`,
        headers: bearer(coach.accessToken),
        payload: {
          athleteId: athlete.user.athleteId,
          startDate: eightDaysAgo,
          weekConfigs: WEEK_CONFIGS,
          coachNotes: 'Deload on week 4',
        },
      });
      const assignmentId = assigned.json().id as string;

      await app.inject({
        method: 'PATCH',
        url: `/assignments/${assignmentId}`,
        headers: bearer(coach.accessToken),
        payload: { weekVisibility },
      });

      const athleteList = await app.inject({
        method: 'GET',
        url: '/assignments',
        headers: bearer(athlete.accessToken),
      });
      const athleteGet = await app.inject({
        method: 'GET',
        url: `/assignments/${assignmentId}`,
        headers: bearer(athlete.accessToken),
      });
      const coachGet = await app.inject({
        method: 'GET',
        url: `/assignments/${assignmentId}`,
        headers: bearer(coach.accessToken),
      });

      const weeksOf = (assignment: { weekConfigs: Array<{ weekNumber: number }> }) =>
        assignment.weekConfigs.map((config) => config.weekNumber);

      return {
        listedWeeks: weeksOf(athleteList.json().items[0]),
        fetched: athleteGet.json(),
        fetchedWeeks: weeksOf(athleteGet.json()),
        coachWeeks: weeksOf(coachGet.json()),
      };
    }

    it('shows only the current week when current_only', async () => {
      const result = await assignInSecondWeek('current_only');

      expect(result.listedWeeks).toEqual([2]);
      expect(result.fetchedWeeks).toEqual([2]);
      expect(result.fetched.days).toHaveLength(1);
      expect(result.fetched.coachNotes).toBe('Deload on week 4');
      expect(result.coachWeeks).toEqual([1, 2, 3, 4]);
    });

    it('shows the current and next week when current_and_next', async () => {
      const result = await assignInSecondWeek('current_and_next');

      expect(result.listedWeeks).toEqual([2, 3]);
      expect(result.fetchedWeeks).toEqual([2, 3]);
      expect(result.coachWeeks).toEqual([1, 2, 3, 4]);
    });

    it('shows every week when all', async () => {
      const result = await assignInSecondWeek('all');

      expect(result.listedWeeks).toEqual([1, 2, 3, 4]);
      expect(result.fetchedWeeks).toEqual([1, 2, 3, 4]);
      expect(result.coachWeeks).toEqual([1, 2, 3, 4]);
    });
  });

  it('updates status, coachNotes, weekVisibility and weekConfigs, incrementing version', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app, { email: 'update@ironforge.test' });
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const assignResponse = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });
    const assignmentId = assignResponse.json().id as string;

    const response = await app.inject({
      method: 'PATCH',
      url: `/assignments/${assignmentId}`,
      headers: bearer(coach.accessToken),
      payload: {
        status: 'paused',
        coachNotes: 'Take it easy this week',
        weekVisibility: 'all',
        weekConfigs: [{ weekNumber: 1 }],
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();

    expect(body.status).toBe('paused');
    expect(body.coachNotes).toBe('Take it easy this week');
    expect(body.weekVisibility).toBe('all');
    expect(body.weekConfigs).toHaveLength(1);
    expect(body.version).toBe(2);
  });

  it('updates only the fields sent in a partial PATCH', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app, { email: 'partial@ironforge.test' });
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);
    const assigned = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });

    const response = await app.inject({
      method: 'PATCH',
      url: `/assignments/${assigned.json().id}`,
      headers: bearer(coach.accessToken),
      payload: { coachNotes: 'Only the note changes' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      coachNotes: 'Only the note changes',
      status: assigned.json().status,
      weekVisibility: assigned.json().weekVisibility,
      version: 2,
    });
  });

  it('answers 404 when another coach updates or deletes an assignment', async () => {
    const owner = await registerCoach(app);
    const other = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });
    const athlete = await registerAthlete(app, { email: 'owned@ironforge.test' });
    await activateAthlete(owner.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(owner.accessToken, exercise.id);
    const assigned = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(owner.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });
    const url = `/assignments/${assigned.json().id}`;

    const patched = await app.inject({
      method: 'PATCH',
      url,
      headers: bearer(other.accessToken),
      payload: { coachNotes: 'Not mine' },
    });
    const deleted = await app.inject({ method: 'DELETE', url, headers: bearer(other.accessToken) });

    expect(patched.statusCode).toBe(404);
    expect(patched.json().error.code).toBe('ASSIGNMENT_NOT_FOUND');
    expect(deleted.statusCode).toBe(404);
    expect(deleted.json().error.code).toBe('ASSIGNMENT_NOT_FOUND');
  });

  it('rejects a PATCH carrying days with SNAPSHOT_IMMUTABLE', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app, { email: 'immutable@ironforge.test' });
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const assignResponse = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });
    const assignmentId = assignResponse.json().id as string;

    const response = await app.inject({
      method: 'PATCH',
      url: `/assignments/${assignmentId}`,
      headers: bearer(coach.accessToken),
      payload: { days: [] },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('SNAPSHOT_IMMUTABLE');
  });

  it('soft deletes an assignment', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app, { email: 'delete@ironforge.test' });
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const exercise = await seedExercise();
    const template = await createTemplate(coach.accessToken, exercise.id);

    const assignResponse = await app.inject({
      method: 'POST',
      url: `/plan-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
    });
    const assignmentId = assignResponse.json().id as string;

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/assignments/${assignmentId}`,
      headers: bearer(coach.accessToken),
    });

    expect(deleted.statusCode).toBe(204);

    const after = await app.inject({
      method: 'GET',
      url: `/assignments/${assignmentId}`,
      headers: bearer(coach.accessToken),
    });

    expect(after.statusCode).toBe(404);
  });
});
