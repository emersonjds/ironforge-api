import { describe, expect, it } from 'vitest';
import { exercises } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const STORAGE_ENV = {
  STORAGE_ENDPOINT: 'http://localhost:9000',
  STORAGE_REGION: 'us-east-1',
  STORAGE_BUCKET: 'ironforge-videos',
  STORAGE_ACCESS_KEY: 'ironforge',
  STORAGE_SECRET_KEY: 'ironforge-secret',
};

const { app, db } = await createTestApp(STORAGE_ENV);

const NONEXISTENT_ID = '00000000-0000-4000-8000-000000000000';

async function seedGlobalExercise() {
  const [row] = await db
    .insert(exercises)
    .values({
      name: 'Back Squat',
      primaryMuscle: 'quads',
      equipment: 'barbell',
      movementPattern: 'squat',
    })
    .returning({ id: exercises.id });

  return row!.id;
}

async function requestUpload(accessToken: string, sizeBytes: number, title = 'Squat cue') {
  return app.inject({
    method: 'POST',
    url: '/videos/uploads',
    headers: bearer(accessToken),
    payload: { title, contentType: 'video/mp4', sizeBytes, performerGender: 'female' },
  });
}

async function createYoutubeVideo(accessToken: string) {
  const created = await app.inject({
    method: 'POST',
    url: '/videos/youtube',
    headers: bearer(accessToken),
    payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Bench cue' },
  });

  return created.json().id as string;
}

describe('video uploads against object storage', () => {
  it('rejects an invalid upload request with 422', async () => {
    const coach = await registerCoach(app);

    const response = await requestUpload(coach.accessToken, -1);

    expect(response.statusCode).toBe(422);
  });

  it('answers 404 when completing another coach upload', async () => {
    const owner = await registerCoach(app);
    const other = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });
    const ticket = await requestUpload(owner.accessToken, 16);

    const response = await app.inject({
      method: 'POST',
      url: `/videos/${ticket.json().videoId}/complete`,
      headers: bearer(other.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('VIDEO_NOT_FOUND');
  });

  it('refuses to complete a video that was not created as an upload', async () => {
    const coach = await registerCoach(app);
    const videoId = await createYoutubeVideo(coach.accessToken);

    const response = await app.inject({
      method: 'POST',
      url: `/videos/${videoId}/complete`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('NOT_AN_UPLOAD');
  });

  it('answers 409 when completing an upload that was never PUT to storage', async () => {
    const coach = await registerCoach(app);
    const ticket = await requestUpload(coach.accessToken, 16);

    const response = await app.inject({
      method: 'POST',
      url: `/videos/${ticket.json().videoId}/complete`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('UPLOAD_NOT_FOUND');
  });

  it('rejects an unsupported video container before reaching storage', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/videos/uploads',
      headers: bearer(coach.accessToken),
      payload: { title: 'Squat cue', contentType: 'video/x-flv', sizeBytes: 16 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('UNSUPPORTED_VIDEO_TYPE');
  });

  it('runs the full upload flow and serves a signed playback url', async () => {
    const coach = await registerCoach(app);
    const payload = Buffer.from('fake squat video bytes');
    const ticket = await requestUpload(coach.accessToken, payload.byteLength);

    expect(ticket.statusCode).toBe(201);
    const { videoId, uploadUrl } = ticket.json();

    const pending = await app.inject({
      method: 'GET',
      url: `/videos/${videoId}`,
      headers: bearer(coach.accessToken),
    });
    expect(pending.json().playback.kind).toBe('unavailable');

    const put = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4', 'content-length': String(payload.byteLength) },
      body: payload,
    });
    expect(put.status).toBe(200);

    const completed = await app.inject({
      method: 'POST',
      url: `/videos/${videoId}/complete`,
      headers: bearer(coach.accessToken),
    });

    expect(completed.statusCode).toBe(200);
    expect(completed.json()).toMatchObject({ status: 'ready', playback: { kind: 'file' } });

    const read = await app.inject({
      method: 'GET',
      url: `/videos/${videoId}`,
      headers: bearer(coach.accessToken),
    });
    const played = await fetch(read.json().playback.url);

    expect(played.status).toBe(200);
    expect(Buffer.from(await played.arrayBuffer()).toString()).toBe('fake squat video bytes');
  });

  it('filters the library by status, source, performer, title and linked exercise', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();
    const pending = await requestUpload(coach.accessToken, 16, 'Squat depth cue');
    const youtubeId = await createYoutubeVideo(coach.accessToken);

    await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId: youtubeId, isPrimary: true },
    });

    const byUploadFilters = await app.inject({
      method: 'GET',
      url: '/videos?status=pending&source=upload&performerGender=female&search=depth',
      headers: bearer(coach.accessToken),
    });
    const byExercise = await app.inject({
      method: 'GET',
      url: `/videos?linkedToExerciseId=${exerciseId}`,
      headers: bearer(coach.accessToken),
    });

    expect(byUploadFilters.json()).toMatchObject({
      total: 1,
      items: [{ id: pending.json().videoId }],
    });
    expect(byExercise.json()).toMatchObject({ total: 1, items: [{ id: youtubeId }] });
  });

  it('renames, verifies and unverifies a video', async () => {
    const coach = await registerCoach(app);
    const videoId = await createYoutubeVideo(coach.accessToken);

    const verified = await app.inject({
      method: 'PATCH',
      url: `/videos/${videoId}`,
      headers: bearer(coach.accessToken),
      payload: { title: 'Bench setup', performerGender: 'male', verified: true },
    });
    const unverified = await app.inject({
      method: 'PATCH',
      url: `/videos/${videoId}`,
      headers: bearer(coach.accessToken),
      payload: { verified: false },
    });

    expect(verified.statusCode).toBe(200);
    expect(verified.json()).toMatchObject({ title: 'Bench setup', performerGender: 'male' });
    expect(verified.json().verifiedAt).not.toBeNull();
    expect(unverified.json()).toMatchObject({ title: 'Bench setup', verifiedAt: null });
  });

  it('answers 404 for demo operations on missing exercises, videos and links', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();
    const videoId = await createYoutubeVideo(coach.accessToken);

    const missingExercise = await app.inject({
      method: 'POST',
      url: `/exercises/${NONEXISTENT_ID}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId, isPrimary: true },
    });
    const missingVideo = await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId: NONEXISTENT_ID, isPrimary: true },
    });
    const missingLinkUpdate = await app.inject({
      method: 'PATCH',
      url: `/exercises/${exerciseId}/demos/${videoId}`,
      headers: bearer(coach.accessToken),
      payload: { isPrimary: false },
    });
    const missingLinkDelete = await app.inject({
      method: 'DELETE',
      url: `/exercises/${exerciseId}/demos/${videoId}`,
      headers: bearer(coach.accessToken),
    });

    expect(missingExercise.json().error.code).toBe('EXERCISE_NOT_FOUND');
    expect(missingVideo.json().error.code).toBe('VIDEO_NOT_FOUND');
    expect(missingLinkUpdate.json().error.code).toBe('DEMO_NOT_FOUND');
    expect(missingLinkDelete.json().error.code).toBe('DEMO_NOT_FOUND');
    expect(
      [missingExercise, missingVideo, missingLinkUpdate, missingLinkDelete].map(
        (response) => response.statusCode,
      ),
    ).toEqual([404, 404, 404, 404]);
  });
});
