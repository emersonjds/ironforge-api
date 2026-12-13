import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  athleteInvites,
  athleteProfiles,
  coachProfiles,
  refreshTokens,
  users,
} from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

const PAST = new Date('2020-01-01T00:00:00Z');

async function login(password: string) {
  return app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email: 'coach@ironforge.test', password },
  });
}

async function createInvite(accessToken: string) {
  const invite = await app.inject({
    method: 'POST',
    url: '/athletes/invites',
    headers: bearer(accessToken),
    payload: {},
  });

  return invite.json().token as string;
}

async function registerWithInvite(inviteToken: string) {
  return app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email: 'invited@ironforge.test',
      password: 'super-secret-pass',
      displayName: 'Invited Athlete',
      profile: 'athlete',
      inviteToken,
    },
  });
}

describe('auth error paths', () => {
  it('locks the account after repeated wrong passwords, even for the right one', async () => {
    await registerCoach(app);

    const failures = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      failures.push(await login('wrong-password-here'));
    }
    const locked = await login('super-secret-pass');

    expect(failures.map((response) => response.json().error.code)).toEqual(
      Array(5).fill('INVALID_CREDENTIALS'),
    );
    expect(locked.statusCode).toBe(401);
    expect(locked.json().error.code).toBe('ACCOUNT_LOCKED');
  });

  it('rejects an unknown invite token', async () => {
    const response = await registerWithInvite('not-a-real-invite-token');

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_INVITE');
  });

  it('rejects an expired invite token', async () => {
    const coach = await registerCoach(app);
    const inviteToken = await createInvite(coach.accessToken);
    await db.update(athleteInvites).set({ expiresAt: PAST });

    const response = await registerWithInvite(inviteToken);

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVITE_EXPIRED');
  });

  it('rejects an invite once the coach reached the athlete limit', async () => {
    const coach = await registerCoach(app);
    const inviteToken = await createInvite(coach.accessToken);
    await db.update(coachProfiles).set({ maxAthletes: 0 });

    const response = await registerWithInvite(inviteToken);

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('ATHLETE_LIMIT_REACHED');
  });

  it('rejects an unknown refresh token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: 'not-a-real-refresh-token-value' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('rejects an expired refresh token', async () => {
    const session = await registerCoach(app);
    await db.update(refreshTokens).set({ expiresAt: PAST });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('REFRESH_TOKEN_EXPIRED');
  });
});

describe('auth races and edge cases', () => {
  const register = (payload: Record<string, string>) =>
    app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { password: 'super-secret-pass', ...payload },
    });

  it('answers 409 to the loser of two concurrent coach registrations with the same email', async () => {
    const responses = await Promise.all([
      register({ email: 'race@ironforge.test', displayName: 'Race One', profile: 'coach', slug: 'race-one' }),
      register({ email: 'race@ironforge.test', displayName: 'Race Two', profile: 'coach', slug: 'race-two' }),
    ]);
    const conflicts = responses.filter((response) => response.statusCode === 409);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.json().error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('answers 409 to the loser of two concurrent athlete registrations with the same email', async () => {
    const responses = await Promise.all([
      register({ email: 'race@ironforge.test', displayName: 'Race One', profile: 'athlete' }),
      register({ email: 'race@ironforge.test', displayName: 'Race Two', profile: 'athlete' }),
    ]);
    const conflicts = responses.filter((response) => response.statusCode === 409);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.json().error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('derives the public slug from the display name when none is given', async () => {
    await register({ email: 'named@ironforge.test', displayName: 'Ana Souza', profile: 'coach' });
    await register({ email: 'symbols@ironforge.test', displayName: '!!!', profile: 'coach' });

    const slugs = (await db.select({ slug: coachProfiles.slug }).from(coachProfiles)).map(
      (profile) => profile.slug,
    );

    expect(slugs.sort()).toEqual([
      expect.stringMatching(/^ana-souza-[0-9a-f]{6}$/),
      expect.stringMatching(/^coach-[0-9a-f]{6}$/),
    ]);
  });

  it('accepts logout with a refresh token it does not know', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: 'unknown-refresh-token' },
    });

    expect(response.statusCode).toBe(204);
  });

  it('answers 404 on /auth/me when the user behind the token no longer exists', async () => {
    const athlete = await register({
      email: 'gone@ironforge.test',
      displayName: 'Gone Athlete',
      profile: 'athlete',
    });
    const { accessToken, user } = athlete.json();
    await db.delete(refreshTokens);
    await db.delete(athleteProfiles).where(eq(athleteProfiles.userId, user.id));
    await db.delete(users).where(eq(users.id, user.id));

    const response = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(accessToken) });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('USER_NOT_FOUND');
  });
});

describe('framework request errors', () => {
  it('answers a malformed JSON body with its 4xx code in the API envelope', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"email":',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('FST_ERR_CTP_INVALID_JSON_BODY');
  });
});
