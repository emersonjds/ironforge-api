import { describe, expect, it } from 'vitest';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app } = await createTestApp();

describe('auth', () => {
  it('registers a coach and returns a usable session', async () => {
    const session = await registerCoach(app);

    expect(session.user.coachId).toBe(session.user.id);

    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: bearer(session.accessToken),
    });

    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ email: 'coach@ironforge.test', athleteId: null });
  });

  it('registers an athlete without a coach', async () => {
    const session = await registerAthlete(app);

    expect(session.user.athleteId).toBe(session.user.id);
  });

  it('rejects a duplicate email', async () => {
    await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'coach@ironforge.test',
        password: 'another-secret-pass',
        displayName: 'Other Coach',
        profile: 'coach',
        slug: 'other-coach',
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('rejects a duplicate slug', async () => {
    await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'second@ironforge.test',
        password: 'another-secret-pass',
        displayName: 'Second Coach',
        profile: 'coach',
        slug: 'coach-test',
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('SLUG_ALREADY_TAKEN');
  });

  it('rejects a malformed payload with 422', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'not-an-email', password: 'short', displayName: 'X', profile: 'coach' },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in with valid credentials and rejects wrong ones', async () => {
    await registerCoach(app);

    const ok = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'coach@ironforge.test', password: 'super-secret-pass' },
    });

    expect(ok.statusCode).toBe(200);
    expect(ok.json().accessToken).toBeTypeOf('string');

    const wrong = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'coach@ironforge.test', password: 'wrong-password' },
    });

    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rotates the refresh token and revokes the family on reuse', async () => {
    const session = await registerCoach(app);

    const rotated = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    });

    expect(rotated.statusCode).toBe(200);
    expect(rotated.json().refreshToken).not.toBe(session.refreshToken);

    const reused = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    });

    expect(reused.statusCode).toBe(401);
    expect(reused.json().error.code).toBe('REFRESH_TOKEN_REUSED');

    const afterFamilyRevoke = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: rotated.json().refreshToken },
    });

    expect(afterFamilyRevoke.statusCode).toBe(401);
  });

  it('revokes the refresh token on logout', async () => {
    const session = await registerCoach(app);

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: session.refreshToken },
    });

    expect(logout.statusCode).toBe(204);

    const refresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    });

    expect(refresh.statusCode).toBe(401);
  });

  it('rejects an unauthenticated request to /auth/me', async () => {
    const response = await app.inject({ method: 'GET', url: '/auth/me' });

    expect(response.statusCode).toBe(401);
  });
});
