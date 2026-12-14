import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { coachAthleteRelations, progressPhotos } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const STORAGE_ENV = {
  STORAGE_ENDPOINT: 'http://localhost:9000',
  STORAGE_REGION: 'us-east-1',
  STORAGE_BUCKET: 'ironforge-videos',
  STORAGE_ACCESS_KEY: 'ironforge',
  STORAGE_SECRET_KEY: 'ironforge-secret',
};

const { app, db } = await createTestApp(STORAGE_ENV);

async function linkCoachAthlete(coachId: string, athleteId: string) {
  await db.insert(coachAthleteRelations).values({ coachId, athleteId, status: 'active' });
}

function measurementPayload(overrides: Record<string, unknown> = {}) {
  return {
    measuredAt: new Date().toISOString(),
    weightKg: 82.5,
    bodyFatPercent: 15.4,
    waistCm: 80.2,
    ...overrides,
  };
}

describe('measurements', () => {
  it('lets a coach record a measurement for their athlete and read it back', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      athleteId: athlete.user.athleteId,
      recordedBy: coach.user.coachId,
      weightKg: 82.5,
      bodyFatPercent: 15.4,
      waistCm: 80.2,
    });

    const list = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
    });

    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0].id).toBe(created.json().id);
  });

  it('lets an athlete read their own measurement series', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });

    const ownList = await app.inject({
      method: 'GET',
      url: '/athletes/me/measurements',
      headers: bearer(athlete.accessToken),
    });

    expect(ownList.statusCode).toBe(200);
    expect(ownList.json()).toHaveLength(1);
    expect(ownList.json()[0]).toMatchObject({ athleteId: athlete.user.athleteId });
  });

  it('answers 404, never 403, when a coach without the relation touches a measurement', async () => {
    const owner = await registerCoach(app);
    const stranger = await registerCoach(app, { email: 'stranger@ironforge.test', slug: 'stranger' });
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(owner.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(owner.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    const createByStranger = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(stranger.accessToken),
      payload: measurementPayload(),
    });
    const patchByStranger = await app.inject({
      method: 'PATCH',
      url: `/measurements/${measurementId}`,
      headers: bearer(stranger.accessToken),
      payload: { weightKg: 90 },
    });
    const deleteByStranger = await app.inject({
      method: 'DELETE',
      url: `/measurements/${measurementId}`,
      headers: bearer(stranger.accessToken),
    });

    expect(createByStranger.statusCode).toBe(404);
    expect(createByStranger.json().error.code).toBe('ATHLETE_NOT_FOUND');
    expect(patchByStranger.statusCode).toBe(404);
    expect(patchByStranger.json().error.code).toBe('MEASUREMENT_NOT_FOUND');
    expect(deleteByStranger.statusCode).toBe(404);
    expect(deleteByStranger.json().error.code).toBe('MEASUREMENT_NOT_FOUND');
  });

  it('answers 404, never 403, when an athlete reads a photo belonging to another athlete', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    const otherAthlete = await registerAthlete(app, { email: 'other-athlete@ironforge.test' });
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    const upload = await app.inject({
      method: 'POST',
      url: `/measurements/${measurementId}/photos/uploads`,
      headers: bearer(coach.accessToken),
      payload: {
        angle: 'front',
        takenAt: new Date().toISOString(),
        contentType: 'image/jpeg',
        sizeBytes: 1024,
      },
    });
    const photoId = upload.json().photoId;

    const asOwner = await app.inject({
      method: 'GET',
      url: `/photos/${photoId}`,
      headers: bearer(athlete.accessToken),
    });
    const asOther = await app.inject({
      method: 'GET',
      url: `/photos/${photoId}`,
      headers: bearer(otherAthlete.accessToken),
    });

    expect(asOwner.statusCode).toBe(200);
    expect(asOther.statusCode).toBe(404);
    expect(asOther.json().error.code).toBe('PHOTO_NOT_FOUND');
  });

  it('lets the owning coach update and then delete a measurement', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    const updated = await app.inject({
      method: 'PATCH',
      url: `/measurements/${measurementId}`,
      headers: bearer(coach.accessToken),
      payload: { weightKg: 79.1 },
    });

    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ weightKg: 79.1, version: 2 });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/measurements/${measurementId}`,
      headers: bearer(coach.accessToken),
    });
    expect(deleted.statusCode).toBe(204);

    const list = await app.inject({
      method: 'GET',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
    });
    expect(list.json()).toHaveLength(0);
  });

  it('returns 404 for a photo id that does not exist', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'GET',
      url: '/photos/00000000-0000-0000-0000-000000000000',
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('PHOTO_NOT_FOUND');
  });

  it('answers 409 when completing an upload that was never PUT to storage', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    const upload = await app.inject({
      method: 'POST',
      url: `/measurements/${measurementId}/photos/uploads`,
      headers: bearer(coach.accessToken),
      payload: {
        angle: 'back',
        takenAt: new Date().toISOString(),
        contentType: 'image/png',
        sizeBytes: 2048,
      },
    });

    const completed = await app.inject({
      method: 'POST',
      url: `/photos/${upload.json().photoId}/complete`,
      headers: bearer(coach.accessToken),
    });

    expect(completed.statusCode).toBe(409);
    expect(completed.json().error.code).toBe('UPLOAD_NOT_FOUND');
  });

  it('answers 409 when the stored object size does not match the declared one', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    const actualPayload = Buffer.from('the actually stored payload');

    const upload = await app.inject({
      method: 'POST',
      url: `/measurements/${measurementId}/photos/uploads`,
      headers: bearer(coach.accessToken),
      payload: {
        angle: 'side',
        takenAt: new Date().toISOString(),
        contentType: 'image/webp',
        sizeBytes: actualPayload.byteLength,
      },
    });

    await fetch(upload.json().uploadUrl, {
      method: 'PUT',
      headers: {
        'content-type': 'image/webp',
        'content-length': String(actualPayload.byteLength),
      },
      body: actualPayload,
    });

    // The client declared the real size to get a valid signed PUT through, then
    // the record is tampered with to simulate a declaration that never matched.
    await db
      .update(progressPhotos)
      .set({ sizeBytes: actualPayload.byteLength + 1 })
      .where(eq(progressPhotos.id, upload.json().photoId));

    const completed = await app.inject({
      method: 'POST',
      url: `/photos/${upload.json().photoId}/complete`,
      headers: bearer(coach.accessToken),
    });

    expect(completed.statusCode).toBe(409);
    expect(completed.json().error.code).toBe('UPLOAD_SIZE_MISMATCH');
  });

  it('rejects free text notes over the size limit with 422', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const response = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload({ notes: 'a'.repeat(2001) }),
    });

    expect(response.statusCode).toBe(422);
  });

  it('lists the photos of a measurement for both the coach and the owning athlete', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    const otherAthlete = await registerAthlete(app, { email: 'photo-list-outsider@ironforge.test' });
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    for (const angle of ['front', 'back', 'side']) {
      const upload = await app.inject({
        method: 'POST',
        url: `/measurements/${measurementId}/photos/uploads`,
        headers: bearer(coach.accessToken),
        payload: {
          angle,
          takenAt: new Date().toISOString(),
          contentType: 'image/jpeg',
          sizeBytes: 1024,
        },
      });
      expect(upload.statusCode).toBe(201);
    }

    const asCoach = await app.inject({
      method: 'GET',
      url: `/measurements/${measurementId}/photos`,
      headers: bearer(coach.accessToken),
    });

    expect(asCoach.statusCode).toBe(200);
    expect(asCoach.json()).toHaveLength(3);
    // The angle column is a Postgres enum, so it sorts in declaration order —
    // front, back, side — which is also the order a coach reads them in.
    expect(asCoach.json().map((photo: { angle: string }) => photo.angle)).toEqual([
      'front',
      'back',
      'side',
    ]);
    expect(asCoach.json()[0]).not.toHaveProperty('storageKey');

    const asOwner = await app.inject({
      method: 'GET',
      url: `/measurements/${measurementId}/photos`,
      headers: bearer(athlete.accessToken),
    });

    expect(asOwner.statusCode).toBe(200);
    expect(asOwner.json()).toHaveLength(3);

    const asOutsider = await app.inject({
      method: 'GET',
      url: `/measurements/${measurementId}/photos`,
      headers: bearer(otherAthlete.accessToken),
    });

    expect(asOutsider.statusCode).toBe(404);
    expect(asOutsider.json().error.code).toBe('MEASUREMENT_NOT_FOUND');
  });

  it('lists a photo without a read url while its upload is still pending', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });

    await app.inject({
      method: 'POST',
      url: `/measurements/${created.json().id}/photos/uploads`,
      headers: bearer(coach.accessToken),
      payload: {
        angle: 'front',
        takenAt: new Date().toISOString(),
        contentType: 'image/jpeg',
        sizeBytes: 1024,
      },
    });

    const listed = await app.inject({
      method: 'GET',
      url: `/measurements/${created.json().id}/photos`,
      headers: bearer(coach.accessToken),
    });

    expect(listed.statusCode).toBe(200);
    expect(listed.json()[0]).toMatchObject({ status: 'pending', url: null });
  });

  it('answers 404 when listing photos of a measurement that does not exist', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'GET',
      url: '/measurements/00000000-0000-4000-8000-000000000000/photos',
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(404);
  });

  it('answers 404 when a coach without the relation completes, lists or edits photos and measurements', async () => {
    const owner = await registerCoach(app);
    const stranger = await registerCoach(app, { email: 'stranger@ironforge.test', slug: 'stranger' });
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(owner.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(owner.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;
    const upload = await app.inject({
      method: 'POST',
      url: `/measurements/${measurementId}/photos/uploads`,
      headers: bearer(owner.accessToken),
      payload: {
        angle: 'front',
        takenAt: new Date().toISOString(),
        contentType: 'image/jpeg',
        sizeBytes: 16,
      },
    });
    const strangerHeaders = bearer(stranger.accessToken);

    const completeOther = await app.inject({
      method: 'POST',
      url: `/photos/${upload.json().photoId}/complete`,
      headers: strangerHeaders,
    });
    const completeMissing = await app.inject({
      method: 'POST',
      url: '/photos/00000000-0000-4000-8000-000000000000/complete',
      headers: strangerHeaders,
    });
    const listOther = await app.inject({
      method: 'GET',
      url: `/measurements/${measurementId}/photos`,
      headers: strangerHeaders,
    });
    const patchOther = await app.inject({
      method: 'PATCH',
      url: `/measurements/${measurementId}`,
      headers: strangerHeaders,
      payload: { notes: 'Not my athlete' },
    });

    expect(completeOther.json().error.code).toBe('PHOTO_NOT_FOUND');
    expect(completeMissing.json().error.code).toBe('PHOTO_NOT_FOUND');
    expect(listOther.json().error.code).toBe('MEASUREMENT_NOT_FOUND');
    expect(patchOther.json().error.code).toBe('MEASUREMENT_NOT_FOUND');
    expect(
      [completeOther, completeMissing, listOther, patchOther].map((response) => response.statusCode),
    ).toEqual([404, 404, 404, 404]);
  });

  it('runs the full photo flow against real object storage without ever leaking the storage key', async () => {
    const coach = await registerCoach(app);
    const athlete = await registerAthlete(app);
    await linkCoachAthlete(coach.user.coachId, athlete.user.athleteId);

    const created = await app.inject({
      method: 'POST',
      url: `/athletes/${athlete.user.athleteId}/measurements`,
      headers: bearer(coach.accessToken),
      payload: measurementPayload(),
    });
    const measurementId = created.json().id;

    const payload = Buffer.from('fake progress photo bytes');

    const upload = await app.inject({
      method: 'POST',
      url: `/measurements/${measurementId}/photos/uploads`,
      headers: bearer(coach.accessToken),
      payload: {
        angle: 'front',
        takenAt: new Date().toISOString(),
        contentType: 'image/jpeg',
        sizeBytes: payload.byteLength,
      },
    });

    expect(upload.statusCode).toBe(201);
    expect(upload.json()).not.toHaveProperty('storageKey');
    const { photoId, uploadUrl } = upload.json();

    const put = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg', 'content-length': String(payload.byteLength) },
      body: payload,
    });
    expect(put.status).toBe(200);

    const completed = await app.inject({
      method: 'POST',
      url: `/photos/${photoId}/complete`,
      headers: bearer(coach.accessToken),
    });

    expect(completed.statusCode).toBe(200);
    expect(completed.json().status).toBe('ready');
    expect(completed.json().url).toMatch(/^http/);
    expect(completed.json()).not.toHaveProperty('storageKey');

    const read = await app.inject({
      method: 'GET',
      url: `/photos/${photoId}`,
      headers: bearer(coach.accessToken),
    });

    expect(read.statusCode).toBe(200);
    expect(read.json().url).toMatch(/^http/);
    expect(read.json()).not.toHaveProperty('storageKey');
  });
});
