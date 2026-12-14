import { desc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { coachPaymentAudit } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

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

  describe('pix payment key', () => {
    const validKeys: Array<{ pixKeyType: string; pixKey: string; expectedPixKey: string }> = [
      { pixKeyType: 'cpf', pixKey: '111.444.777-35', expectedPixKey: '11144477735' },
      { pixKeyType: 'cnpj', pixKey: '11.222.333/0001-81', expectedPixKey: '11222333000181' },
      { pixKeyType: 'email', pixKey: 'Coach.Pix@IronForge.Test', expectedPixKey: 'coach.pix@ironforge.test' },
      { pixKeyType: 'phone', pixKey: '+5511987654321', expectedPixKey: '+5511987654321' },
      {
        pixKeyType: 'random',
        pixKey: 'A1B2C3D4-E5F6-4A5B-8C7D-1234567890AB',
        expectedPixKey: 'a1b2c3d4-e5f6-4a5b-8c7d-1234567890ab',
      },
    ];

    for (const { pixKeyType, pixKey, expectedPixKey } of validKeys) {
      it(`saves and reads back a valid ${pixKeyType} pix key`, async () => {
        const session = await registerCoach(app);

        const patch = await app.inject({
          method: 'PATCH',
          url: '/coaches/me',
          headers: bearer(session.accessToken),
          payload: { pixKey, pixKeyType, monthlyPriceCents: 25000, paymentNotes: 'Pix até dia 5' },
        });

        expect(patch.statusCode).toBe(200);
        expect(patch.json()).toMatchObject({
          pixKey: expectedPixKey,
          pixKeyType,
          monthlyPriceCents: 25000,
          paymentNotes: 'Pix até dia 5',
        });

        const get = await app.inject({
          method: 'GET',
          url: '/coaches/me',
          headers: bearer(session.accessToken),
        });

        expect(get.json()).toMatchObject({ pixKey: expectedPixKey, pixKeyType });
      });
    }

    it('rejects a cpf with a wrong check digit', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: '111.444.777-36', pixKeyType: 'cpf' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a cpf with all repeated digits', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: '111.111.111-11', pixKeyType: 'cpf' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a cpf with the wrong number of digits', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: '1114447773', pixKeyType: 'cpf' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a cnpj with all repeated digits', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: '11.111.111/1111-11', pixKeyType: 'cnpj' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a cnpj with a wrong check digit', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: '11.222.333/0001-82', pixKeyType: 'cnpj' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a malformed email pix key', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: 'not-an-email', pixKeyType: 'email' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a phone pix key without the +55 country code', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: '11987654321', pixKeyType: 'phone' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects an invalid uuid for a random pix key', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: 'not-a-uuid', pixKeyType: 'random' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a pix key sent without its type', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: 'coach@ironforge.test' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('rejects a pix key type sent without a key', async () => {
      const session = await registerCoach(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKeyType: 'email' },
      });

      expect(response.statusCode).toBe(422);
    });

    it('accepts clearing both the pix key and type together', async () => {
      const session = await registerCoach(app);

      await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: 'coach@ironforge.test', pixKeyType: 'email' },
      });

      const response = await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(session.accessToken),
        payload: { pixKey: null, pixKeyType: null },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ pixKey: null, pixKeyType: null });
    });
  });

  describe('pix payment audit', () => {
    const auditFor = (coachId: string) =>
      db
        .select()
        .from(coachPaymentAudit)
        .where(eq(coachPaymentAudit.coachId, coachId))
        .orderBy(desc(coachPaymentAudit.changedAt));

    const patch = (token: string, payload: Record<string, unknown>) =>
      app.inject({ method: 'PATCH', url: '/coaches/me', headers: bearer(token), payload });

    it('records the previous and the new key when the pix key changes', async () => {
      const session = await registerCoach(app);

      await patch(session.accessToken, { pixKey: 'first@ironforge.test', pixKeyType: 'email' });
      await patch(session.accessToken, { pixKey: 'second@ironforge.test', pixKeyType: 'email' });

      const trail = await auditFor(session.user.id);

      expect(trail).toHaveLength(2);
      expect(trail[0]).toMatchObject({
        previousPixKey: 'first@ironforge.test',
        newPixKey: 'second@ironforge.test',
        changedBy: session.user.id,
      });
      expect(trail[1]).toMatchObject({ previousPixKey: null, newPixKey: 'first@ironforge.test' });
    });

    it('records a change to the monthly price', async () => {
      const session = await registerCoach(app);

      await patch(session.accessToken, { monthlyPriceCents: 19900 });

      const [entry] = await auditFor(session.user.id);

      expect(entry).toMatchObject({
        previousMonthlyPriceCents: null,
        newMonthlyPriceCents: 19900,
      });
    });

    it('does not record when the payment fields are untouched', async () => {
      const session = await registerCoach(app);

      await patch(session.accessToken, { bio: 'treino de forca' });

      expect(await auditFor(session.user.id)).toHaveLength(0);
    });

    it('does not record when the pix key is written with the same value', async () => {
      const session = await registerCoach(app);

      await patch(session.accessToken, { pixKey: 'same@ironforge.test', pixKeyType: 'email' });
      await patch(session.accessToken, { pixKey: 'same@ironforge.test', pixKeyType: 'email' });

      expect(await auditFor(session.user.id)).toHaveLength(1);
    });

    it('records clearing the key, which is how an attacker would cover tracks', async () => {
      const session = await registerCoach(app);

      await patch(session.accessToken, { pixKey: 'gone@ironforge.test', pixKeyType: 'email' });
      await patch(session.accessToken, { pixKey: null, pixKeyType: null });

      const [entry] = await auditFor(session.user.id);

      expect(entry).toMatchObject({ previousPixKey: 'gone@ironforge.test', newPixKey: null });
    });
  });
});
