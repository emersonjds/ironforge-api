import { describe, expect, it } from 'vitest';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const { app } = await createTestApp();

describe('coaches', () => {
  it('returns the authenticated coach profile with the active athlete count', async () => {
    const session = await registerCoach(app);

    const response = await app.inject({
      method: 'GET',
      url: '/coaches/me',
      headers: bearer(session.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: session.user.id,
      slug: 'coach-test',
      displayName: 'Coach Test',
      activeAthleteCount: 0,
      maxAthletes: null,
    });
  });

  it('rejects an unauthenticated request', async () => {
    const response = await app.inject({ method: 'GET', url: '/coaches/me' });

    expect(response.statusCode).toBe(401);
  });

  it('updates the coach profile', async () => {
    const session = await registerCoach(app);

    const response = await app.inject({
      method: 'PATCH',
      url: '/coaches/me',
      headers: bearer(session.accessToken),
      payload: {
        displayName: 'New Name',
        bio: 'Strength coach',
        cref: '123456-G/SP',
        specialties: ['chest', 'back_lats'],
        maxAthletes: 5,
        slug: 'new-slug',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      displayName: 'New Name',
      bio: 'Strength coach',
      cref: '123456-G/SP',
      specialties: ['chest', 'back_lats'],
      maxAthletes: 5,
      slug: 'new-slug',
    });
  });

  it('rejects a duplicate slug on update', async () => {
    await registerCoach(app, { email: 'coach1@ironforge.test', slug: 'coach-one' });
    const second = await registerCoach(app, { email: 'coach2@ironforge.test', slug: 'coach-two' });

    const response = await app.inject({
      method: 'PATCH',
      url: '/coaches/me',
      headers: bearer(second.accessToken),
      payload: { slug: 'coach-one' },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('SLUG_ALREADY_TAKEN');
  });

  it('exposes the public coach profile by slug without auth or private data', async () => {
    await registerCoach(app);

    const response = await app.inject({ method: 'GET', url: '/coaches/by-slug/coach-test' });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body).toMatchObject({ displayName: 'Coach Test', bio: null, cref: null, specialties: [] });
    expect(body.email).toBeUndefined();
    expect(body.maxAthletes).toBeUndefined();
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await app.inject({ method: 'GET', url: '/coaches/by-slug/no-such-coach' });

    expect(response.statusCode).toBe(404);
  });
});
