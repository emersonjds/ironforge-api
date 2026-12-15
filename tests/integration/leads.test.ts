import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';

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
    student_range: string;
    source: string;
    consent_version: string;
  }>(sql`select name, email, whatsapp, student_range, source, consent_version from leads`);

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
        student_range: '16-40',
        source: 'lp',
        consent_version: 'lp-2026-12-14',
      },
    ]);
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

  it.each(['123', '12345678901234', 'abc'])('rejects the whatsapp %s', async (whatsapp) => {
    const response = await postLead({ ...validLead, whatsapp });

    expect(response.statusCode).toBe(422);
  });

  it('rejects an unknown field', async () => {
    const response = await postLead({ ...validLead, ip: '10.0.0.1' });

    expect(response.statusCode).toBe(422);
  });

  it('lets the restricted role insert but never update or delete a lead', async () => {
    await postLead(validLead);

    const asRestrictedRole = (statement: ReturnType<typeof sql>) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`set local role ironforge_app`);
        await tx.execute(statement);
      });

    await expect(asRestrictedRole(sql`update leads set name = 'changed'`)).rejects.toThrow();
    await expect(asRestrictedRole(sql`delete from leads`)).rejects.toThrow();
    expect(await storedLeads()).toHaveLength(1);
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
