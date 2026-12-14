import { Writable } from 'node:stream';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import { athleteInvites, coachProfiles } from '../../src/shared/db/schema/index.js';
import { buildApp } from '../../src/shared/http/app.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';
import { databaseUrlFor, TEST_ENV } from '../helpers/env.js';

const { app, db } = await createTestApp();
const { app: limitedApp } = await createTestApp({
  NODE_ENV: 'production',
  CORS_ORIGINS: 'https://app.ironforge.com.br',
});

async function createInvite(payload: { email?: string } = {}) {
  const coach = await registerCoach(app, { displayName: 'Coach Ana' });
  await db
    .update(coachProfiles)
    .set({ bio: 'Strength coach' })
    .where(eq(coachProfiles.userId, coach.user.coachId));
  const response = await app.inject({
    method: 'POST',
    url: '/athletes/invites',
    headers: bearer(coach.accessToken),
    payload,
  });

  return { coach, invite: response.json<{ id: string; token: string; expiresAt: string }>() };
}

const preview = (token: string) => app.inject({ method: 'GET', url: `/invites/${token}` });

describe('GET /invites/:token', () => {
  it('returns the coach data and the invited email without ids', async () => {
    const { coach, invite } = await createInvite({ email: 'student@ironforge.test' });

    const response = await preview(invite.token);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      coachName: 'Coach Ana',
      coachAvatarUrl: null,
      coachBio: 'Strength coach',
      athleteEmail: 'student@ironforge.test',
      expiresAt: invite.expiresAt,
    });
    expect(response.body).not.toContain(coach.user.id);
    expect(response.body).not.toContain(invite.id);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers INVALID_INVITE for an unknown token', async () => {
    const response = await preview('not-a-real-token');

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_INVITE');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers INVITE_EXPIRED for an expired token', async () => {
    const { invite } = await createInvite();
    await db
      .update(athleteInvites)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(athleteInvites.id, invite.id));

    const response = await preview(invite.token);

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVITE_EXPIRED');
  });

  it('answers INVALID_INVITE for an already accepted token', async () => {
    const { invite } = await createInvite();
    await registerAthlete(app, { email: 'accepted@ironforge.test', inviteToken: invite.token });

    const response = await preview(invite.token);

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_INVITE');
  });

  it('answers INVALID_INVITE for a revoked token', async () => {
    const { coach, invite } = await createInvite();
    await app.inject({
      method: 'DELETE',
      url: `/athletes/invites/${invite.id}`,
      headers: bearer(coach.accessToken),
    });

    const response = await preview(invite.token);

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_INVITE');
  });
});

describe('GET /invites/:token rate limit', () => {
  it('answers 429 after 20 lookups from the same IP', async () => {
    const lookup = () => limitedApp.inject({ method: 'GET', url: '/invites/unknown-token' });

    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await lookup()).statusCode).toBe(400);
    }

    expect((await lookup()).statusCode).toBe(429);
  });
});

describe('GET /invites/:token logging', () => {
  it('keeps the token out of the logs', async () => {
    const { invite } = await createInvite();
    const lines: string[] = [];
    const logStream = new Writable({
      write: (chunk: Buffer, _encoding, done) => {
        lines.push(chunk.toString());
        done();
      },
    });
    const loggedApp = await buildApp({
      env: loadEnv({ ...TEST_ENV, LOG_LEVEL: 'info', DATABASE_URL: databaseUrlFor('invites') }),
      db,
      logStream,
    });

    const response = await loggedApp.inject({ method: 'GET', url: `/invites/${invite.token}` });
    const unmatched = await loggedApp.inject({ method: 'GET', url: `/invites/${invite.token}/extra` });
    await loggedApp.close();

    expect(response.statusCode).toBe(200);
    expect(unmatched.statusCode).toBe(404);
    expect(unmatched.json().error.code).toBe('NOT_FOUND');
    expect(unmatched.body).not.toContain(invite.token);
    const log = lines.join('');
    expect(log).toContain('/invites/:token');
    expect(log).toContain('/invites/:redacted/extra');
    expect(log).not.toContain(invite.token);
  });
});
