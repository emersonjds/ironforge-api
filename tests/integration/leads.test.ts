import { Writable } from 'node:stream';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import { buildApp } from '../../src/shared/http/app.js';
import { createTestApp } from '../helpers/app.js';
import { databaseUrlFor, TEST_ENV } from '../helpers/env.js';

const { app, db } = await createTestApp();

const LP_ORIGIN = 'https://ironforge.com.br';

const validLead = {
  name: '  Ana Personal  ',
  email: 'Ana.Personal@Example.com',
  whatsapp: '+55 (11) 98765-4321',
  studentRange: '16-40',
  consent: true,
};

const postLead = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/leads', payload });

const storedLeads = () =>
  db.execute<{
    name: string;
    email: string;
    whatsapp: string | null;
    audience: string;
    student_range: string | null;
    source: string;
    consent_version: string;
  }>(sql`select name, email, whatsapp, audience, student_range, source, consent_version from leads`);

const rlsDenial = { cause: { message: expect.stringMatching(/permission denied|row-level security/) } };

const asRestrictedRole = (statement: ReturnType<typeof sql>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`set local role ironforge_app`);
    await tx.execute(statement);
  });

describe('POST /leads', () => {
  it('accepts a lead and stores it normalized with the consent version', async () => {
    const response = await postLead(validLead);

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ status: 'received' });
    expect(await storedLeads()).toEqual([
      {
        name: 'Ana Personal',
        email: 'ana.personal@example.com',
        whatsapp: '5511987654321',
        audience: 'coach',
        student_range: '16-40',
        source: 'lp',
        consent_version: 'lp-2026-12-14',
      },
    ]);
  });

  it('accepts an athlete lead without studentRange and stores it as athlete', async () => {
    const { studentRange: _studentRange, ...athleteLead } = validLead;

    const response = await postLead({ ...athleteLead, audience: 'athlete' });

    expect(response.statusCode).toBe(202);
    const [stored] = await storedLeads();
    expect(stored).toMatchObject({ audience: 'athlete', student_range: null });
  });

  it('stores a coach lead that names its audience', async () => {
    const response = await postLead({ ...validLead, audience: 'coach' });

    expect(response.statusCode).toBe(202);
    const [stored] = await storedLeads();
    expect(stored).toMatchObject({ audience: 'coach', student_range: '16-40' });
  });

  it.each([
    ['an athlete lead with studentRange', { audience: 'athlete' }],
    ['a coach lead without studentRange', { audience: 'coach', studentRange: undefined }],
    ['a lead without audience nor studentRange', { studentRange: undefined }],
    ['an unknown audience', { audience: 'gym' }],
  ])('rejects %s with the validation error shape', async (_label, override) => {
    const response = await postLead({ ...validLead, ...override });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Request payload is invalid.' },
    });
    expect(await storedLeads()).toHaveLength(0);
  });

  it('refuses a coach row without student_range at the database', async () => {
    await expect(
      db.execute(
        sql`insert into leads (name, email, audience, source, consent_version, consented_at) values ('A B', 'a@b.co', 'coach', 'lp', 'v', now())`,
      ),
    ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/check constraint/) } });
  });

  it.each([
    [
      'an athlete row with student_range',
      sql`insert into leads (name, email, audience, student_range, source, consent_version, consented_at) values ('A B', 'a@b.co', 'athlete', '1-15', 'lp', 'v', now())`,
    ],
    [
      'an unknown audience',
      sql`insert into leads (name, email, audience, source, consent_version, consented_at) values ('A B', 'a@b.co', 'gym', 'lp', 'v', now())`,
    ],
  ])('refuses %s at the database', async (_case, statement) => {
    await expect(db.execute(statement)).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/check constraint/) },
    });
  });

  it('never echoes the email back', async () => {
    const response = await postLead(validLead);

    expect(response.body.toLowerCase()).not.toContain('ana.personal@example.com');
  });

  it.each([
    ['missing', { consent: undefined }],
    ['false', { consent: false }],
  ])('rejects a lead whose consent is %s', async (_label, override) => {
    const response = await postLead({ ...validLead, ...override });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Request payload is invalid.' },
    });
    expect(await storedLeads()).toHaveLength(0);
  });

  it('answers 202 to a filled honeypot and stores nothing', async () => {
    const response = await postLead({ ...validLead, website: 'http://spam.example.com' });

    expect(response.statusCode).toBe(202);
    expect(await storedLeads()).toHaveLength(0);
  });

  it('keeps one row for the same email sent twice within 24 hours', async () => {
    await postLead(validLead);
    const second = await postLead({ ...validLead, email: 'ana.personal@example.com' });

    expect(second.statusCode).toBe(202);
    expect(await storedLeads()).toHaveLength(1);
  });

  it('stores a new row once the previous lead of the same email is older than 24 hours', async () => {
    await postLead(validLead);
    await db.execute(sql`update leads set created_at = now() - interval '25 hours'`);

    await postLead(validLead);

    expect(await storedLeads()).toHaveLength(2);
  });

  it('keeps one row when the same email arrives twice at the same time', async () => {
    await Promise.all([postLead(validLead), postLead(validLead)]);

    expect(await storedLeads()).toHaveLength(1);
  });

  it('stores the name in NFC form', async () => {
    await postLead({ ...validLead, name: 'Jose\u0301 Silva' });

    const [stored] = await storedLeads();
    expect(stored?.name).toBe('Jos\u00e9 Silva');
  });

  it.each(['Ana\u0000Personal', 'Ana\u200bPersonal', 'Ana\u202ePersonal', ' A '])(
    'rejects the name %j',
    async (name) => {
      const response = await postLead({ ...validLead, name });

      expect(response.statusCode).toBe(422);
    },
  );

  it.each(['123', '12345678901234', 'abc', '+55 11 98765-4321 ramal', '55.11.98765.4321'])(
    'rejects the whatsapp %s',
    async (whatsapp) => {
      const response = await postLead({ ...validLead, whatsapp });

      expect(response.statusCode).toBe(422);
    },
  );

  it('rejects an unknown field', async () => {
    const response = await postLead({ ...validLead, ip: '10.0.0.1' });

    expect(response.statusCode).toBe(422);
  });

  it('lets the restricted role insert but never update or delete a lead', async () => {
    await postLead(validLead);

    await expect(asRestrictedRole(sql`update leads set name = 'changed'`)).rejects.toMatchObject(rlsDenial);
    await expect(asRestrictedRole(sql`delete from leads`)).rejects.toMatchObject(rlsDenial);
    expect(await storedLeads()).toHaveLength(1);
  });

  it('never lets the restricted role read a lead', async () => {
    await postLead(validLead);

    await expect(asRestrictedRole(sql`select id from leads`)).rejects.toMatchObject(rlsDenial);
  });

  it('logs the received lead without email, name or whatsapp', async () => {
    const lines: string[] = [];
    const logStream = new Writable({
      write: (chunk: Buffer, _encoding, done) => {
        lines.push(chunk.toString());
        done();
      },
    });
    const loggedApp = await buildApp({
      env: loadEnv({ ...TEST_ENV, LOG_LEVEL: 'info', DATABASE_URL: databaseUrlFor('leads') }),
      db,
      logStream,
    });

    await loggedApp.inject({ method: 'POST', url: '/leads', payload: validLead });
    await loggedApp.close();

    const received = lines.find((line) => line.includes('lead received'));
    expect(received).toBeDefined();
    const logs = lines.join('\n').toLowerCase();
    expect(logs).not.toContain('ana.personal@example.com');
    expect(logs).not.toContain('ana personal');
    expect(logs).not.toContain('98765');
  });
});

describe('POST /leads rate limit', () => {
  it('limits one remote address to 5 posts, counting invalid bodies and ignoring a spoofed X-Forwarded-For', async () => {
    const { app: productionApp } = await createTestApp({ NODE_ENV: 'production', CORS_ORIGINS: LP_ORIGIN });
    const postFrom = (attempt: number, payload: Record<string, unknown>) =>
      productionApp.inject({
        method: 'POST',
        url: '/leads',
        payload,
        remoteAddress: '203.0.113.7',
        headers: { 'x-forwarded-for': `198.51.100.${attempt}` },
      });

    const statuses: number[] = [];
    for (const attempt of [1, 2, 3]) statuses.push((await postFrom(attempt, {})).statusCode);
    for (const attempt of [4, 5]) statuses.push((await postFrom(attempt, validLead)).statusCode);
    statuses.push((await postFrom(6, validLead)).statusCode);

    expect(statuses).toEqual([422, 422, 422, 202, 202, 429]);
  });
});

describe('POST /leads cors', () => {
  it('answers the landing page preflight for an origin in CORS_ORIGINS', async () => {
    const { app: productionApp } = await createTestApp({ NODE_ENV: 'production', CORS_ORIGINS: LP_ORIGIN });

    const response = await productionApp.inject({
      method: 'OPTIONS',
      url: '/leads',
      headers: {
        origin: LP_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(LP_ORIGIN);
  });
});
