import { createHmac } from 'node:crypto';
import { Writable } from 'node:stream';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import {
  athleteInvites,
  athleteProfiles,
  coachProfiles,
  refreshTokens,
  users,
} from '../../src/shared/db/schema/index.js';
import { buildApp } from '../../src/shared/http/app.js';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';
import { databaseUrlFor, TEST_ENV } from '../helpers/env.js';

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

describe('access token verification', () => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

  const signToken = (algorithm: 'HS256' | 'HS512', claims: object) => {
    const unsigned = `${encode({ alg: algorithm, typ: 'JWT' })}.${encode(claims)}`;
    const signature = createHmac(algorithm === 'HS256' ? 'sha256' : 'sha512', TEST_ENV.JWT_SECRET)
      .update(unsigned)
      .digest('base64url');

    return `${unsigned}.${signature}`;
  };

  async function claimsOfFreshCoach() {
    const coach = await registerCoach(app);
    const [, encodedClaims = ''] = coach.accessToken.split('.');
    const { sub, email, coachId } = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString()) as Record<
      string,
      string
    >;
    const inOneMinute = Math.floor(Date.now() / 1000) + 60;

    return {
      accessToken: coach.accessToken,
      claims: { sub, email, coachId, iss: 'ironforge-api', aud: 'ironforge-clients', exp: inOneMinute },
    };
  }

  const callWith = (token: string) =>
    app.inject({ method: 'GET', url: '/assignments', headers: bearer(token) });

  it('accepts the token the API issued', async () => {
    const { accessToken, claims } = await claimsOfFreshCoach();

    expect((await callWith(accessToken)).statusCode).toBe(200);
    expect((await callWith(signToken('HS256', claims))).statusCode).toBe(200);
  });

  it('rejects a token without exp', async () => {
    const { claims } = await claimsOfFreshCoach();

    const { exp: _exp, ...claimsWithoutExp } = claims;

    expect((await callWith(signToken('HS256', claimsWithoutExp))).statusCode).toBe(401);
  });

  it('rejects a token signed with another algorithm', async () => {
    const { claims } = await claimsOfFreshCoach();
    expect((await callWith(signToken('HS512', claims))).statusCode).toBe(401);
  });

  it('rejects a token with a foreign issuer or audience', async () => {
    const { claims } = await claimsOfFreshCoach();
    const foreignIssuer = signToken('HS256', { ...claims, iss: 'someone-else' });
    const foreignAudience = signToken('HS256', { ...claims, aud: 'someone-else' });

    expect((await callWith(foreignIssuer)).statusCode).toBe(401);
    expect((await callWith(foreignAudience)).statusCode).toBe(401);
  });
});

describe('registration conflict logging', () => {
  it('answers 409 for a taken email and keeps the email out of the logs', async () => {
    const lines: string[] = [];
    const logStream = new Writable({
      write: (chunk: Buffer, _encoding, done) => {
        lines.push(chunk.toString());
        done();
      },
    });
    const loggedApp = await buildApp({
      env: loadEnv({ ...TEST_ENV, LOG_LEVEL: 'info', DATABASE_URL: databaseUrlFor('auth_errors') }),
      db,
      logStream,
    });
    const register = () =>
      loggedApp.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'collide@ironforge.test',
          password: 'super-secret-pass',
          displayName: 'Collide',
          profile: 'athlete',
        },
      });

    await register();
    const duplicate = await register();
    await loggedApp.close();

    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('EMAIL_ALREADY_REGISTERED');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('')).not.toContain('collide@ironforge.test');
    expect(lines.join('')).not.toContain('super-secret-pass');
  });
});
