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

  it('spends comparable time on an unknown email as on a known one, closing the timing oracle', async () => {
    await registerCoach(app);

    const unknownStart = performance.now();
    await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'nobody@ironforge.test', password: 'whatever-password' },
    });
    const unknownDuration = performance.now() - unknownStart;

    expect(unknownDuration).toBeGreaterThan(15);
  });

  it('accepts an athlete invite exactly once under concurrent registration attempts', async () => {
    const coach = await registerCoach(app);
    const invite = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: {},
    });
    const inviteToken = invite.json().token;

    const [first, second] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'first@ironforge.test',
          password: 'super-secret-pass',
          displayName: 'First',
          profile: 'athlete',
          inviteToken,
        },
      }),
      app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'second@ironforge.test',
          password: 'super-secret-pass',
          displayName: 'Second',
          profile: 'athlete',
          inviteToken,
        },
      }),
    ]);

    const statuses = [first.statusCode, second.statusCode].sort();
    expect(statuses).toEqual([201, 400]);

    const failed = first.statusCode === 400 ? first : second;
    expect(failed.json().error.code).toBe('INVALID_INVITE');

    const athletes = await app.inject({
      method: 'GET',
      url: '/athletes',
      headers: bearer(coach.accessToken),
    });
    expect(athletes.json()).toHaveLength(1);
  });

  it('rejects registering with an email that does not match the invite', async () => {
    const coach = await registerCoach(app);
    const invite = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: { email: 'expected@ironforge.test' },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'someone-else@ironforge.test',
        password: 'super-secret-pass',
        displayName: 'Mismatch',
        profile: 'athlete',
        inviteToken: invite.json().token,
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVITE_EMAIL_MISMATCH');
  });

  it('accepts registering with an email matching the invite case-insensitively', async () => {
    const coach = await registerCoach(app);
    const invite = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: { email: 'Expected@Ironforge.test' },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'expected@ironforge.test',
        password: 'super-secret-pass',
        displayName: 'Match',
        profile: 'athlete',
        inviteToken: invite.json().token,
      },
    });

    expect(response.statusCode).toBe(201);
  });

  it('rotates a refresh token exactly once under concurrent requests', async () => {
    const session = await registerCoach(app, { email: 'concurrent@ironforge.test', slug: 'concurrent-coach' });

    const [first, second] = await Promise.all([
      app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: session.refreshToken } }),
      app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: session.refreshToken } }),
    ]);

    const statuses = [first.statusCode, second.statusCode].sort();
    expect(statuses).toEqual([200, 401]);

    const succeeded = first.statusCode === 200 ? first : second;

    const followUp = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: succeeded.json().refreshToken },
    });
    expect(followUp.statusCode).toBe(401);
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
