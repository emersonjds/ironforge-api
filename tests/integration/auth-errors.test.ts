import { describe, expect, it } from 'vitest';
import {
  athleteInvites,
  coachProfiles,
  refreshTokens,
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
