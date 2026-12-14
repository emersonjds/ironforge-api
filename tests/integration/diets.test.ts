import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { coachAthleteRelations } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function activateAthlete(coachId: string, athleteId: string) {
  await db.insert(coachAthleteRelations).values({ coachId, athleteId, status: 'active' });
}

function templateBody(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    name: 'Cutting Diet Block',
    content: 'Breakfast: eggs and oats.\nLunch: rice, chicken, salad.',
    ...overrides,
  };
}

async function createTemplate(coachToken: string, overrides: Partial<Record<string, unknown>> = {}) {
  const response = await app.inject({
    method: 'POST',
    url: '/diet-templates',
    headers: bearer(coachToken),
    payload: templateBody(overrides),
  });

  return response.json() as { id: string; name: string; content: string; version: number };
}

describe('diets', () => {
  it('rejects an unauthenticated request', async () => {
    const response = await app.inject({ method: 'GET', url: '/diet-templates' });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an athlete creating a diet template', async () => {
    const athlete = await registerAthlete(app);

    const response = await app.inject({
      method: 'POST',
      url: '/diet-templates',
      headers: bearer(athlete.accessToken),
      payload: templateBody(),
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('COACH_PROFILE_REQUIRED');
  });

  it('creates, lists, updates and soft-deletes a template, isolating other coaches with 404', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });

    const created = await createTemplate(coach.accessToken);
    expect(created.version).toBe(1);

    const list = await app.inject({
      method: 'GET',
      url: '/diet-templates',
      headers: bearer(coach.accessToken),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);

    const foreignGet = await app.inject({
      method: 'GET',
      url: `/diet-templates/${created.id}`,
      headers: bearer(otherCoach.accessToken),
    });

    expect(foreignGet.statusCode).toBe(404);
    expect(foreignGet.json().error.code).toBe('DIET_TEMPLATE_NOT_FOUND');

    const updated = await app.inject({
      method: 'PATCH',
      url: `/diet-templates/${created.id}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Renamed Diet' },
    });

    expect(updated.statusCode).toBe(200);
    expect(updated.json().name).toBe('Renamed Diet');
    expect(updated.json().version).toBe(2);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/diet-templates/${created.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(deleted.statusCode).toBe(204);

    const afterDelete = await app.inject({
      method: 'GET',
      url: `/diet-templates/${created.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(afterDelete.statusCode).toBe(404);
  });

  it('assigns a diet template to an athlete as a frozen snapshot', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId },
    });

    expect(response.statusCode).toBe(201);
    const assigned = response.json();

    expect(assigned.athleteId).toBe(athlete.user.athleteId);
    expect(assigned.coachId).toBe(coach.user.coachId);
    expect(assigned.templateId).toBe(template.id);
    expect(assigned.name).toBe(template.name);
    expect(assigned.content).toBe(template.content);
    expect(assigned.version).toBe(1);
  });

  it('returns ATHLETE_NOT_FOUND when the athlete does not belong to the coach', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ATHLETE_NOT_FOUND');
  });

  it('returns 404 assigning a template owned by another coach', async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, {
      email: 'assign-other@ironforge.test',
      slug: 'assign-other',
    });
    const athlete = await registerAthlete(app);
    await activateAthlete(otherCoach.user.coachId, athlete.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/assign`,
      headers: bearer(otherCoach.accessToken),
      payload: { athleteId: athlete.user.athleteId },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('DIET_TEMPLATE_NOT_FOUND');
  });

  it('filters the list by name with the search query', async () => {
    const coach = await registerCoach(app, { email: 'search@ironforge.test', slug: 'search-coach' });
    await createTemplate(coach.accessToken, { name: 'Cutting 1800kcal' });
    await createTemplate(coach.accessToken, { name: 'Bulking 3200kcal' });

    const hit = await app.inject({
      method: 'GET',
      url: '/diet-templates?search=cutting',
      headers: bearer(coach.accessToken),
    });

    expect(hit.statusCode).toBe(200);
    expect(hit.json().items.map((item: { name: string }) => item.name)).toEqual(['Cutting 1800kcal']);

    const miss = await app.inject({
      method: 'GET',
      url: '/diet-templates?search=keto',
      headers: bearer(coach.accessToken),
    });

    expect(miss.json().items).toHaveLength(0);
  });

  it('patches content alone without touching the name', async () => {
    const coach = await registerCoach(app, { email: 'patch-content@ironforge.test', slug: 'patch-content' });
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'PATCH',
      url: `/diet-templates/${template.id}`,
      headers: bearer(coach.accessToken),
      payload: { content: 'Cafe da manha: 4 ovos.' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ name: template.name, content: 'Cafe da manha: 4 ovos.' });
  });

  it('reads back a template by id for its owner', async () => {
    const coach = await registerCoach(app, { email: 'get-owner@ironforge.test', slug: 'get-owner' });
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'GET',
      url: `/diet-templates/${template.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: template.id,
      name: template.name,
      content: template.content,
    });
  });

  it('answers 404 editing a template owned by another coach', async () => {
    const coach = await registerCoach(app, { email: 'patch-owner@ironforge.test', slug: 'patch-owner' });
    const otherCoach = await registerCoach(app, { email: 'patch-other@ironforge.test', slug: 'patch-other' });
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'PATCH',
      url: `/diet-templates/${template.id}`,
      headers: bearer(otherCoach.accessToken),
      payload: { name: 'Hijacked' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('DIET_TEMPLATE_NOT_FOUND');

    const owned = await app.inject({
      method: 'GET',
      url: `/diet-templates/${template.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(owned.json().name).toBe(template.name);
  });

  it('answers 404 deleting a template owned by another coach', async () => {
    const coach = await registerCoach(app, { email: 'del-owner@ironforge.test', slug: 'del-owner' });
    const otherCoach = await registerCoach(app, { email: 'del-other@ironforge.test', slug: 'del-other' });
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'DELETE',
      url: `/diet-templates/${template.id}`,
      headers: bearer(otherCoach.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('DIET_TEMPLATE_NOT_FOUND');

    const owned = await app.inject({
      method: 'GET',
      url: `/diet-templates/${template.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(owned.statusCode).toBe(200);
  });

  it('answers 404 bulk-assigning a template owned by another coach', async () => {
    const coach = await registerCoach(app, { email: 'bulk-owner@ironforge.test', slug: 'bulk-owner' });
    const otherCoach = await registerCoach(app, { email: 'bulk-other@ironforge.test', slug: 'bulk-other' });
    const athlete = await registerAthlete(app, { email: 'bulk-other-athlete@ironforge.test' });
    await activateAthlete(otherCoach.user.coachId, athlete.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/bulk-assign`,
      headers: bearer(otherCoach.accessToken),
      payload: { athleteIds: [athlete.user.athleteId] },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('DIET_TEMPLATE_NOT_FOUND');
  });

  it('never lets a template edit made after assignment reach the athlete diet', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId },
    });

    await app.inject({
      method: 'PATCH',
      url: `/diet-templates/${template.id}`,
      headers: bearer(coach.accessToken),
      payload: { name: 'Bulking Diet Block', content: 'Everything changed.' },
    });

    const currentDiet = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.athleteId}/diet`,
      headers: bearer(coach.accessToken),
    });

    expect(currentDiet.statusCode).toBe(200);
    expect(currentDiet.json().name).toBe(template.name);
    expect(currentDiet.json().content).toBe(template.content);
  });

  it('bulk-assigns to many athletes in a single call, one row per athlete', async () => {
    const coach = await registerCoach(app);
    const athleteA = await registerAthlete(app, { email: 'bulk-a@ironforge.test' });
    const athleteB = await registerAthlete(app, { email: 'bulk-b@ironforge.test' });
    await activateAthlete(coach.user.coachId, athleteA.user.athleteId);
    await activateAthlete(coach.user.coachId, athleteB.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/bulk-assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteIds: [athleteA.user.athleteId, athleteB.user.athleteId] },
    });

    expect(response.statusCode).toBe(201);
    const items = response.json().items as Array<{ athleteId: string; content: string }>;

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.athleteId).sort()).toEqual(
      [athleteA.user.athleteId, athleteB.user.athleteId].sort(),
    );
    expect(items.every((item) => item.content === template.content)).toBe(true);
  });

  it('bulk-assign is all-or-nothing when one athlete id is invalid', async () => {
    const coach = await registerCoach(app);
    const athleteA = await registerAthlete(app, { email: 'valid@ironforge.test' });
    const strangerAthlete = await registerAthlete(app, { email: 'stranger@ironforge.test' });
    await activateAthlete(coach.user.coachId, athleteA.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/bulk-assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteIds: [athleteA.user.athleteId, strangerAthlete.user.athleteId] },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_ATHLETES');
    expect(response.json().error.details.athleteIds).toContain(strangerAthlete.user.athleteId);

    const diet = await app.inject({
      method: 'GET',
      url: `/athletes/${athleteA.user.athleteId}/diet`,
      headers: bearer(coach.accessToken),
    });

    expect(diet.statusCode).toBe(404);
  });

  it('respects the bulk-assign athlete ceiling', async () => {
    const coach = await registerCoach(app);
    const template = await createTemplate(coach.accessToken);
    const tooManyAthleteIds = Array.from({ length: 201 }, () => randomUUID());

    const response = await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/bulk-assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteIds: tooManyAthleteIds },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('TOO_MANY_ATHLETES');
  });

  it('lets an athlete read their own current diet', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app, { email: 'own-diet@ironforge.test' });
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/athletes/me/diet',
      headers: bearer(athlete.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().athleteId).toBe(athlete.user.athleteId);
    expect(response.json().content).toBe(template.content);
  });

  it('returns 404, not an empty 200, when the athlete has no diet assigned', async () => {
    const athlete = await registerAthlete(app, { email: 'no-diet@ironforge.test' });

    const response = await app.inject({
      method: 'GET',
      url: '/athletes/me/diet',
      headers: bearer(athlete.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('DIET_NOT_FOUND');
  });

  it("answers 404, never another coach's data, reading an athlete diet outside the tenant", async () => {
    const coach = await registerCoach(app);
    const otherCoach = await registerCoach(app, { email: 'read-other@ironforge.test', slug: 'read-other' });
    const athlete = await registerAthlete(app, { email: 'tenant-diet@ironforge.test' });
    await activateAthlete(coach.user.coachId, athlete.user.athleteId);
    const template = await createTemplate(coach.accessToken);

    await app.inject({
      method: 'POST',
      url: `/diet-templates/${template.id}/assign`,
      headers: bearer(coach.accessToken),
      payload: { athleteId: athlete.user.athleteId },
    });

    const foreignRead = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.athleteId}/diet`,
      headers: bearer(otherCoach.accessToken),
    });

    expect(foreignRead.statusCode).toBe(404);
    expect(foreignRead.json().error.code).toBe('DIET_NOT_FOUND');
  });
});
