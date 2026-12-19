import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { athleteProfiles, coachAthleteRelations, users } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function inviteAndRegisterAthlete(
  coachToken: string,
  overrides: { email?: string; displayName?: string } = {},
) {
  const invite = await app.inject({
    method: 'POST',
    url: '/athletes/invites',
    headers: bearer(coachToken),
    payload: {},
  });

  const athlete = await registerAthlete(app, {
    email: overrides.email ?? 'athlete@ironforge.test',
    displayName: overrides.displayName,
    inviteToken: invite.json().token,
  });

  return { invite, athlete };
}

describe('athletes', () => {
  it('completes the invite flow and lists the athlete as active', async () => {
    const coach = await registerCoach(app);

    const { invite, athlete } = await inviteAndRegisterAthlete(coach.accessToken);

    expect(invite.statusCode).toBe(201);
    expect(invite.json().deepLink).toBe(`ironforge://invite/${invite.json().token}`);

    const list = await app.inject({
      method: 'GET',
      url: '/athletes',
      headers: bearer(coach.accessToken),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      items: [{ id: athlete.user.id, email: 'athlete@ironforge.test', status: 'active' }],
      total: 1,
    });
  });

  it('filters the athlete list by status', async () => {
    const coach = await registerCoach(app);
    await inviteAndRegisterAthlete(coach.accessToken);

    const active = await app.inject({
      method: 'GET',
      url: '/athletes?status=active',
      headers: bearer(coach.accessToken),
    });
    const pending = await app.inject({
      method: 'GET',
      url: '/athletes?status=pending',
      headers: bearer(coach.accessToken),
    });

    expect(active.json().items).toHaveLength(1);
    expect(pending.json()).toEqual({ items: [], total: 0 });
  });

  describe('list paging and search', () => {
    const listNames = async (token: string, query: string) => {
      const response = await app.inject({
        method: 'GET',
        url: `/athletes${query}`,
        headers: bearer(token),
      });
      const body: { items: { displayName: string }[]; total: number } = response.json();
      return { names: body.items.map((athlete) => athlete.displayName), total: body.total };
    };

    const seedRoster = async () => {
      const coach = await registerCoach(app);
      await inviteAndRegisterAthlete(coach.accessToken, {
        email: 'carla@ironforge.test',
        displayName: 'Carla',
      });
      await inviteAndRegisterAthlete(coach.accessToken, { email: 'ana@ironforge.test', displayName: 'Ana' });
      await inviteAndRegisterAthlete(coach.accessToken, { email: 'bia@gym.test', displayName: '100% Bia' });
      return coach;
    };

    it('returns the default page ordered by display name with the total', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '')).toEqual({
        names: ['100% Bia', 'Ana', 'Carla'],
        total: 3,
      });
    });

    it('applies limit and offset while keeping the total', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '?limit=1&offset=1')).toEqual({ names: ['Ana'], total: 3 });
    });

    it('searches case-insensitively by name and by email', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '?q=%20carLA%20')).toEqual({ names: ['Carla'], total: 1 });
      expect(await listNames(coach.accessToken, '?q=GYM.test')).toEqual({ names: ['100% Bia'], total: 1 });
    });

    it('treats % and _ in q literally', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '?q=0%25')).toEqual({ names: ['100% Bia'], total: 1 });
      expect(await listNames(coach.accessToken, '?q=%25')).toEqual({ names: ['100% Bia'], total: 1 });
      expect(await listNames(coach.accessToken, '?q=_')).toEqual({ names: [], total: 0 });
    });

    it('combines status and q', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '?status=active&q=ana')).toEqual({
        names: ['Ana'],
        total: 1,
      });
      expect(await listNames(coach.accessToken, '?status=pending&q=ana')).toEqual({ names: [], total: 0 });
    });

    it("never lists another coach's athletes", async () => {
      await seedRoster();
      const otherCoach = await registerCoach(app, {
        email: 'other-coach@ironforge.test',
        slug: 'other-coach',
      });

      expect(await listNames(otherCoach.accessToken, '?q=ana')).toEqual({ names: [], total: 0 });
    });

    const updateAthleteByEmail = async (
      email: string,
      changes: { status?: 'pending' | 'terminated'; goal?: 'strength' | 'cutting' },
    ) => {
      const [athlete] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      if (changes.status) {
        await db
          .update(coachAthleteRelations)
          .set({ status: changes.status })
          .where(eq(coachAthleteRelations.athleteId, athlete!.id));
      }
      if (changes.goal) {
        await db
          .update(athleteProfiles)
          .set({ goal: changes.goal })
          .where(eq(athleteProfiles.userId, athlete!.id));
      }
    };

    it("counts only the caller's roster when both coaches have athletes", async () => {
      await seedRoster();
      const otherCoach = await registerCoach(app, {
        email: 'other-coach@ironforge.test',
        slug: 'other-coach',
      });
      await inviteAndRegisterAthlete(otherCoach.accessToken, {
        email: 'dora@ironforge.test',
        displayName: 'Dora',
      });

      expect(await listNames(otherCoach.accessToken, '')).toEqual({ names: ['Dora'], total: 1 });
      expect(await listNames(otherCoach.accessToken, '?limit=1&offset=5')).toEqual({ names: [], total: 1 });
    });

    it('keeps the total on an empty page beyond the end', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '?offset=10')).toEqual({ names: [], total: 3 });
    });

    it('treats a backslash in q literally', async () => {
      const coach = await seedRoster();

      expect(await listNames(coach.accessToken, '?q=%5C')).toEqual({ names: [], total: 0 });
    });

    it('filters by several statuses at once', async () => {
      const coach = await seedRoster();
      await updateAthleteByEmail('carla@ironforge.test', { status: 'terminated' });
      await updateAthleteByEmail('ana@ironforge.test', { status: 'pending' });

      expect(await listNames(coach.accessToken, '?status=active&status=pending')).toEqual({
        names: ['100% Bia', 'Ana'],
        total: 2,
      });
      expect(await listNames(coach.accessToken, '?status=terminated')).toEqual({
        names: ['Carla'],
        total: 1,
      });
    });

    it('filters by goal, alone and with q', async () => {
      const coach = await seedRoster();
      await updateAthleteByEmail('ana@ironforge.test', { goal: 'strength' });
      await updateAthleteByEmail('carla@ironforge.test', { goal: 'cutting' });

      expect(await listNames(coach.accessToken, '?goal=strength')).toEqual({ names: ['Ana'], total: 1 });
      expect(await listNames(coach.accessToken, '?goal=cutting&q=a')).toEqual({ names: ['Carla'], total: 1 });
      expect(await listNames(coach.accessToken, '?goal=strength&q=carla')).toEqual({ names: [], total: 0 });
    });

    it('rejects an unknown status or goal', async () => {
      const coach = await registerCoach(app);

      for (const query of ['?status=active&status=bogus', '?goal=bogus']) {
        const response = await app.inject({
          method: 'GET',
          url: `/athletes${query}`,
          headers: bearer(coach.accessToken),
        });
        expect(response.statusCode).toBe(422);
      }
    });

    it('rejects limit 0 and limit 101', async () => {
      const coach = await registerCoach(app);

      for (const limit of [0, 101]) {
        const response = await app.inject({
          method: 'GET',
          url: `/athletes?limit=${limit}`,
          headers: bearer(coach.accessToken),
        });
        expect(response.statusCode).toBe(422);
      }
    });
  });

  it('gets a single athlete of the authenticated coach', async () => {
    const coach = await registerCoach(app);
    const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

    const response = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: athlete.user.id, status: 'active' });
  });

  it('updates an athlete of the authenticated coach', async () => {
    const coach = await registerCoach(app);
    const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

    const response = await app.inject({
      method: 'PATCH',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
      payload: { goal: 'strength', experienceLevel: 'advanced', bodyweightKg: 82.5 },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      goal: 'strength',
      experienceLevel: 'advanced',
      bodyweightKg: 82.5,
    });
  });

  it('terminates the coaching relation without deleting the athlete', async () => {
    const coach = await registerCoach(app);
    const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

    const del = await app.inject({
      method: 'DELETE',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(del.statusCode).toBe(204);

    const after = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(after.statusCode).toBe(200);
    expect(after.json()).toMatchObject({ status: 'terminated' });
  });

  it('rejects updating or re-terminating an athlete after the coaching relation ended', async () => {
    const coach = await registerCoach(app);
    const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

    const del = await app.inject({
      method: 'DELETE',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
    });
    expect(del.statusCode).toBe(204);

    const patch = await app.inject({
      method: 'PATCH',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
      payload: { bodyweightKg: 80 },
    });
    expect(patch.statusCode).toBe(404);
    expect(patch.json().error.code).toBe('ATHLETE_NOT_FOUND');

    const secondDelete = await app.inject({
      method: 'DELETE',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
    });
    expect(secondDelete.statusCode).toBe(404);

    const get = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coach.accessToken),
    });
    expect(get.statusCode).toBe(200);
    expect(get.json()).toMatchObject({ status: 'terminated' });
  });

  it('never leaks another coach athlete through get, patch or delete', async () => {
    const coachA = await registerCoach(app, { email: 'coach-a@ironforge.test', slug: 'coach-a' });
    const coachB = await registerCoach(app, { email: 'coach-b@ironforge.test', slug: 'coach-b' });
    const { athlete } = await inviteAndRegisterAthlete(coachA.accessToken);

    const get = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coachB.accessToken),
    });
    const patch = await app.inject({
      method: 'PATCH',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coachB.accessToken),
      payload: { goal: 'strength' },
    });
    const del = await app.inject({
      method: 'DELETE',
      url: `/athletes/${athlete.user.id}`,
      headers: bearer(coachB.accessToken),
    });

    for (const response of [get, patch, del]) {
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('ATHLETE_NOT_FOUND');
    }
  });

  it('reaches the athlete limit and blocks new invites', async () => {
    const coach = await registerCoach(app);

    await app.inject({
      method: 'PATCH',
      url: '/coaches/me',
      headers: bearer(coach.accessToken),
      payload: { maxAthletes: 1 },
    });

    await inviteAndRegisterAthlete(coach.accessToken, { email: 'first@ironforge.test' });

    const blocked = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: {},
    });

    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe('ATHLETE_LIMIT_REACHED');
  });

  it('lists pending invites without leaking the token', async () => {
    const coach = await registerCoach(app);

    const created = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: { email: 'invitee@ironforge.test' },
    });

    const list = await app.inject({
      method: 'GET',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject([{ id: created.json().id, email: 'invitee@ironforge.test' }]);
    expect(list.json()[0].token).toBeUndefined();
    expect(list.json()[0].tokenHash).toBeUndefined();
  });

  it('revokes a pending invite', async () => {
    const coach = await registerCoach(app);

    const created = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: {},
    });

    const revoke = await app.inject({
      method: 'DELETE',
      url: `/athletes/invites/${created.json().id}`,
      headers: bearer(coach.accessToken),
    });

    expect(revoke.statusCode).toBe(204);

    const list = await app.inject({
      method: 'GET',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
    });

    expect(list.json()).toHaveLength(0);
  });

  describe('student phone', () => {
    const createInvite = (coachToken: string, payload: Record<string, unknown>) =>
      app.inject({ method: 'POST', url: '/athletes/invites', headers: bearer(coachToken), payload });

    const patchAthlete = (coachToken: string, athleteId: string, payload: Record<string, unknown>) =>
      app.inject({
        method: 'PATCH',
        url: `/athletes/${athleteId}`,
        headers: bearer(coachToken),
        payload,
      });

    it('normalizes every accepted format to digits with the country code', async () => {
      const coach = await registerCoach(app);

      for (const phone of ['(11) 98765-4321', '+55 11 98765-4321', '11987654321', '5511987654321']) {
        const response = await createInvite(coach.accessToken, { phone });

        expect(response.statusCode).toBe(201);
        expect(response.json().phone).toBe('5511987654321');
      }

      const landline = await createInvite(coach.accessToken, { phone: '(11) 3456-7890' });
      expect(landline.json().phone).toBe('551134567890');

      const withoutPhone = await createInvite(coach.accessToken, {});
      expect(withoutPhone.json().phone).toBeNull();

      const list = await app.inject({
        method: 'GET',
        url: '/athletes/invites',
        headers: bearer(coach.accessToken),
      });
      expect(list.json().map((invite: { phone: string | null }) => invite.phone)).toEqual([
        null,
        '551134567890',
        '5511987654321',
        '5511987654321',
        '5511987654321',
        '5511987654321',
      ]);
    });

    it('rejects a phone that is not a Brazilian number', async () => {
      const coach = await registerCoach(app);
      const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

      for (const phone of ['123', '+1 212 555 0100 99', 'call me 11987654321', '44 1234 567 8901', '']) {
        const invite = await createInvite(coach.accessToken, { phone });
        const patch = await patchAthlete(coach.accessToken, athlete.user.id, { phone });

        expect(invite.statusCode).toBe(422);
        expect(patch.statusCode).toBe(422);
      }
    });

    it('carries the invite phone to the accepted relation, in the list and the detail', async () => {
      const coach = await registerCoach(app);
      const invite = await createInvite(coach.accessToken, { phone: '(21) 99876-5432' });
      const athlete = await registerAthlete(app, { inviteToken: invite.json().token });

      const detail = await app.inject({
        method: 'GET',
        url: `/athletes/${athlete.user.id}`,
        headers: bearer(coach.accessToken),
      });
      const list = await app.inject({ method: 'GET', url: '/athletes', headers: bearer(coach.accessToken) });

      expect(detail.json().phone).toBe('5521998765432');
      expect(list.json().items[0].phone).toBe('5521998765432');
    });

    it('sets and clears the phone of an athlete', async () => {
      const coach = await registerCoach(app);
      const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

      const set = await patchAthlete(coach.accessToken, athlete.user.id, { phone: '11 98765-4321' });
      expect(set.statusCode).toBe(200);
      expect(set.json()).toMatchObject({ phone: '5511987654321' });

      const untouched = await patchAthlete(coach.accessToken, athlete.user.id, { goal: 'strength' });
      expect(untouched.json()).toMatchObject({ phone: '5511987654321', goal: 'strength' });

      const cleared = await patchAthlete(coach.accessToken, athlete.user.id, { phone: null });
      expect(cleared.statusCode).toBe(200);
      expect(cleared.json().phone).toBeNull();
    });

    it("never reads or sets another coach's student phone", async () => {
      const coachA = await registerCoach(app, { email: 'coach-a@ironforge.test', slug: 'coach-a' });
      const coachB = await registerCoach(app, { email: 'coach-b@ironforge.test', slug: 'coach-b' });
      const invite = await createInvite(coachA.accessToken, { phone: '11987654321' });
      const athlete = await registerAthlete(app, { inviteToken: invite.json().token });

      const read = await app.inject({
        method: 'GET',
        url: `/athletes/${athlete.user.id}`,
        headers: bearer(coachB.accessToken),
      });
      const write = await patchAthlete(coachB.accessToken, athlete.user.id, { phone: '21998765432' });
      const listB = await app.inject({
        method: 'GET',
        url: '/athletes',
        headers: bearer(coachB.accessToken),
      });
      const detailA = await app.inject({
        method: 'GET',
        url: `/athletes/${athlete.user.id}`,
        headers: bearer(coachA.accessToken),
      });

      expect(read.statusCode).toBe(404);
      expect(write.statusCode).toBe(404);
      expect(listB.json().items).toEqual([]);
      expect(detailA.json().phone).toBe('5511987654321');
    });
  });

  describe('own profile preferences (me)', () => {
    it('reads the default preferences of a freshly registered athlete', async () => {
      const athlete = await registerAthlete(app);

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        goal: 'hypertrophy',
        experienceLevel: 'intermediate',
        unitSystem: 'kg',
        gender: null,
        videoPerformerPref: 'any',
        onboardingCompleted: false,
      });
    });

    it('updates gender and video performer preference', async () => {
      const athlete = await registerAthlete(app);

      const response = await app.inject({
        method: 'PATCH',
        url: '/athletes/me',
        headers: bearer(athlete.accessToken),
        payload: { gender: 'female', videoPerformerPref: 'same' },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ gender: 'female', videoPerformerPref: 'same' });

      const after = await app.inject({
        method: 'GET',
        url: '/athletes/me',
        headers: bearer(athlete.accessToken),
      });
      expect(after.json()).toMatchObject({ gender: 'female', videoPerformerPref: 'same' });
    });

    it('rejects a coach token', async () => {
      const coach = await registerCoach(app);

      const get = await app.inject({
        method: 'GET',
        url: '/athletes/me',
        headers: bearer(coach.accessToken),
      });
      const patch = await app.inject({
        method: 'PATCH',
        url: '/athletes/me',
        headers: bearer(coach.accessToken),
        payload: { gender: 'male' },
      });

      expect(get.statusCode).toBe(403);
      expect(patch.statusCode).toBe(403);
    });

    it('rejects an unauthenticated request', async () => {
      const get = await app.inject({ method: 'GET', url: '/athletes/me' });
      const patch = await app.inject({ method: 'PATCH', url: '/athletes/me', payload: {} });

      expect(get.statusCode).toBe(401);
      expect(patch.statusCode).toBe(401);
    });

    it('returns 404 when the athlete profile row is missing', async () => {
      const athlete = await registerAthlete(app);
      await db.delete(athleteProfiles).where(eq(athleteProfiles.userId, athlete.user.athleteId));

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('ATHLETE_NOT_FOUND');
    });
  });

  describe('coach payment (pix)', () => {
    it("reads the linked coach's pix payment details", async () => {
      const coach = await registerCoach(app);
      await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(coach.accessToken),
        payload: {
          pixKey: 'coach@ironforge.test',
          pixKeyType: 'email',
          monthlyPriceCents: 25000,
          paymentNotes: 'Pix até dia 5',
        },
      });
      const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        coachDisplayName: 'Coach Test',
        pixKey: 'coach@ironforge.test',
        pixKeyType: 'email',
        monthlyPriceCents: 25000,
        paymentNotes: 'Pix até dia 5',
      });
    });

    it('returns null payment fields when the coach has not configured pix yet', async () => {
      const coach = await registerCoach(app);
      const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        pixKey: null,
        pixKeyType: null,
        monthlyPriceCents: null,
        paymentNotes: null,
      });
    });

    it("reads each athlete's own coach payment details without leaking the other coach's", async () => {
      const coachA = await registerCoach(app, { email: 'coach-a@ironforge.test', slug: 'coach-a' });
      const coachB = await registerCoach(app, {
        email: 'coach-b@ironforge.test',
        slug: 'coach-b',
        displayName: 'Coach B',
      });

      await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(coachA.accessToken),
        payload: { pixKey: 'coach-a@ironforge.test', pixKeyType: 'email', monthlyPriceCents: 10000 },
      });
      await app.inject({
        method: 'PATCH',
        url: '/coaches/me',
        headers: bearer(coachB.accessToken),
        payload: { pixKey: 'coach-b@ironforge.test', pixKeyType: 'email', monthlyPriceCents: 20000 },
      });

      const { athlete: athleteA } = await inviteAndRegisterAthlete(coachA.accessToken, {
        email: 'athlete-a@ironforge.test',
      });
      const { athlete: athleteB } = await inviteAndRegisterAthlete(coachB.accessToken, {
        email: 'athlete-b@ironforge.test',
      });

      const paymentA = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athleteA.accessToken),
      });
      const paymentB = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athleteB.accessToken),
      });

      expect(paymentA.json()).toMatchObject({
        coachDisplayName: 'Coach Test',
        pixKey: 'coach-a@ironforge.test',
        monthlyPriceCents: 10000,
      });
      expect(paymentB.json()).toMatchObject({
        coachDisplayName: 'Coach B',
        pixKey: 'coach-b@ironforge.test',
        monthlyPriceCents: 20000,
      });
    });

    it('returns 404 for an athlete without a coach', async () => {
      const athlete = await registerAthlete(app);

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(404);
    });

    it('returns 404 while the coaching relation is still pending', async () => {
      const coach = await registerCoach(app);
      const athlete = await registerAthlete(app);
      await db
        .insert(coachAthleteRelations)
        .values({ coachId: coach.user.coachId, athleteId: athlete.user.athleteId, status: 'pending' });

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(404);
    });

    it('returns 404 after the coaching relation is terminated', async () => {
      const coach = await registerCoach(app);
      const { athlete } = await inviteAndRegisterAthlete(coach.accessToken);

      await app.inject({
        method: 'DELETE',
        url: `/athletes/${athlete.user.id}`,
        headers: bearer(coach.accessToken),
      });

      const response = await app.inject({
        method: 'GET',
        url: '/athletes/me/coach-payment',
        headers: bearer(athlete.accessToken),
      });

      expect(response.statusCode).toBe(404);
    });
  });
});
