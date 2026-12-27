import { describe, expect, it } from 'vitest';
import { coachAthleteRelations } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function assignCustomExercise() {
  const coach = await registerCoach(app);
  const athlete = await registerAthlete(app);
  await db.insert(coachAthleteRelations).values({
    coachId: coach.user.coachId,
    athleteId: athlete.user.athleteId,
    status: 'active',
  });

  const createExercise = async (name: string) => {
    const created = await app.inject({
      method: 'POST',
      url: '/exercises',
      headers: bearer(coach.accessToken),
      payload: { name, primaryMuscle: 'biceps', equipment: 'dumbbell', movementPattern: 'isolation' },
    });

    return created.json().id as string;
  };
  const assignedId = await createExercise('Assigned Curl');
  const unassignedId = await createExercise('Unassigned Curl');

  const plannedExercise = {
    exerciseId: assignedId,
    order: 0,
    targetSets: 3,
    repRangeMin: 8,
    repRangeMax: 12,
    restSeconds: 60,
    targetRir: 2,
  };
  const template = await app.inject({
    method: 'POST',
    url: '/plan-templates',
    headers: bearer(coach.accessToken),
    payload: {
      name: 'Arm Block',
      weeks: 4,
      days: [{ slotLabel: 'A', slotIndex: 0, name: 'Arm Day', exercises: [plannedExercise] }],
    },
  });
  const assignment = await app.inject({
    method: 'POST',
    url: `/plan-templates/${template.json().id}/assign`,
    headers: bearer(coach.accessToken),
    payload: { athleteId: athlete.user.athleteId, startDate: '2026-09-01' },
  });
  expect(assignment.statusCode).toBe(201);

  const read = (url: string, accessToken = athlete.accessToken) =>
    app.inject({ method: 'GET', url, headers: bearer(accessToken) });
  const listedNames = async () => {
    const response = await read('/exercises?limit=100');

    return response.json().items.map((item: { name: string }) => item.name) as string[];
  };

  return { coach, assignmentId: assignment.json().id as string, assignedId, unassignedId, read, listedNames };
}

describe('coach custom exercise in a plan assigned to the athlete', () => {
  it('shows the athlete the assigned one and hides the rest of the coach library', async () => {
    const { assignedId, unassignedId, read, listedNames } = await assignCustomExercise();

    const assigned = await read(`/exercises/${assignedId}`);

    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().name).toBe('Assigned Curl');
    expect((await read(`/exercises/${unassignedId}`)).statusCode).toBe(404);
    expect((await read(`/exercises/${unassignedId}/demos`)).statusCode).toBe(404);
    const names = await listedNames();
    expect(names).toContain('Assigned Curl');
    expect(names).not.toContain('Unassigned Curl');
  });

  it('keeps it readable for the athlete after the coach deletes it', async () => {
    const { coach, assignedId, read, listedNames } = await assignCustomExercise();

    const removed = await app.inject({
      method: 'DELETE',
      url: `/exercises/${assignedId}`,
      headers: bearer(coach.accessToken),
    });

    expect(removed.statusCode).toBe(204);
    expect((await read(`/exercises/${assignedId}`)).statusCode).toBe(200);
    expect(await listedNames()).toContain('Assigned Curl');
    expect((await read(`/exercises/${assignedId}/demos`)).statusCode).toBe(200);
    expect((await read(`/exercises/${assignedId}`, coach.accessToken)).statusCode).toBe(404);
  });

  it('keeps it readable for the athlete after the coach deletes the plan', async () => {
    const { coach, assignmentId, assignedId, read, listedNames } = await assignCustomExercise();

    const removed = await app.inject({
      method: 'DELETE',
      url: `/assignments/${assignmentId}`,
      headers: bearer(coach.accessToken),
    });

    expect(removed.statusCode).toBe(204);
    expect((await read(`/exercises/${assignedId}`)).statusCode).toBe(200);
    expect(await listedNames()).toContain('Assigned Curl');
  });

  it('never shows it to an athlete without that plan', async () => {
    const { assignedId, read } = await assignCustomExercise();
    const stranger = await registerAthlete(app, { email: 'stranger@ironforge.test' });

    expect((await read(`/exercises/${assignedId}`, stranger.accessToken)).statusCode).toBe(404);
    expect((await read(`/exercises/${assignedId}/demos`, stranger.accessToken)).statusCode).toBe(404);
  });
});
