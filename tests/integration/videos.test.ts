import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { exercises, videos } from '../../src/shared/db/schema/index.js';
import { extractYoutubeVideoId } from '../../src/shared/storage/youtube.js';
import { bearer, createTestApp, registerAthlete, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp();

async function seedGlobalExercise(name = 'Barbell Bench Press') {
  const [row] = await db
    .insert(exercises)
    .values({
      name,
      primaryMuscle: 'chest',
      equipment: 'barbell',
      movementPattern: 'push_h',
    })
    .returning({ id: exercises.id });

  return row!.id;
}

describe('youtube url parsing', () => {
  it('reads the id from every URL form the clients paste', () => {
    const forms = [
      'https://www.youtube.com/watch?v=rT7DgCr-3pg',
      'https://www.youtube.com/watch?app=desktop&v=rT7DgCr-3pg&t=10s',
      'https://www.youtube.com/watch?v=rT7DgCr-3pg&list=PL1234567890&index=2',
      'https://youtu.be/rT7DgCr-3pg',
      'https://youtu.be/rT7DgCr-3pg?si=abc',
      'https://www.youtube.com/embed/rT7DgCr-3pg',
      'https://www.youtube.com/shorts/rT7DgCr-3pg',
      'https://www.youtube-nocookie.com/watch?v=rT7DgCr-3pg',
      'https://www.youtube-nocookie.com/embed/rT7DgCr-3pg',
      'https://m.youtube.com/watch?v=rT7DgCr-3pg',
      'youtube.com/watch?v=rT7DgCr-3pg',
      'rT7DgCr-3pg',
    ];

    for (const form of forms) {
      expect(extractYoutubeVideoId(form), form).toBe('rT7DgCr-3pg');
    }
  });

  it('rejects anything that is not a youtube reference', () => {
    expect(extractYoutubeVideoId('https://vimeo.com/123456')).toBeNull();
    expect(extractYoutubeVideoId('not a url')).toBeNull();
    expect(extractYoutubeVideoId('https://evil.com/?youtube.com/watch?v=rT7DgCr-3pg')).toBeNull();
    expect(extractYoutubeVideoId('https://notyoutube.com/watch?v=rT7DgCr-3pg')).toBeNull();
    expect(extractYoutubeVideoId('https://www.youtube.com/playlist?list=PL1234567890')).toBeNull();
    expect(extractYoutubeVideoId('https://www.youtube.com/')).toBeNull();
  });

  it('answers in milliseconds for a 1MB pathological input, with no ReDoS', () => {
    const payload = 'youtube.com/watch?'.repeat(60_000);

    const start = performance.now();
    const result = extractYoutubeVideoId(payload);
    const elapsedMs = performance.now() - start;

    expect(result).toBeNull();
    expect(elapsedMs).toBeLessThan(50);
  });
});

describe('videos', () => {
  it('adds a youtube video and returns a playable embed', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: {
        url: 'https://www.youtube.com/watch?v=rT7DgCr-3pg',
        title: 'How To: Barbell Bench Press',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      source: 'youtube',
      status: 'ready',
      youtubeVideoId: 'rT7DgCr-3pg',
      playback: {
        kind: 'youtube',
        embedUrl: 'https://www.youtube-nocookie.com/embed/rT7DgCr-3pg',
        watchUrl: 'https://www.youtube.com/watch?v=rT7DgCr-3pg',
      },
    });
  });

  it('rejects a url with no youtube id', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://vimeo.com/123456', title: 'Not youtube' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_YOUTUBE_URL');
  });

  it('rejects an oversized pathological url in milliseconds, before it reaches parsing', async () => {
    const coach = await registerCoach(app);
    const payload = 'youtube.com/watch?'.repeat(50_000);

    const start = performance.now();
    const response = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: payload, title: 'Payload too big' },
    });
    const elapsedMs = performance.now() - start;

    expect(response.statusCode).toBe(422);
    expect(elapsedMs).toBeLessThan(200);
  });

  it('answers 503 for uploads when storage is not configured', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/videos/uploads',
      headers: bearer(coach.accessToken),
      payload: { title: 'My squat cue', contentType: 'video/mp4', sizeBytes: 1024 },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('STORAGE_UNAVAILABLE');
  });

  it('marks a video unavailable while it is not ready, whatever the source', async () => {
    const schema = await import('../../src/shared/db/schema/index.js');
    const coach = await registerCoach(app);

    const [pending] = await db
      .insert(schema.videos)
      .values({
        coachId: coach.user.coachId,
        source: 'youtube',
        title: 'Still processing',
        status: 'error',
        errorReason: 'Owner disabled embedding.',
        youtubeVideoId: 'rT7DgCr-3pg',
      })
      .returning({ id: schema.videos.id });

    const response = await app.inject({
      method: 'GET',
      url: `/videos/${pending!.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(response.json().playback).toEqual({
      kind: 'unavailable',
      reason: 'Owner disabled embedding.',
    });
  });

  it('rejects a non-video content type before reaching storage', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/videos/uploads',
      headers: bearer(coach.accessToken),
      payload: { title: 'Not a video', contentType: 'application/pdf', sizeBytes: 1024 },
    });

    expect(response.statusCode).toBe(422);
  });

  it('hides a video from another coach', async () => {
    const owner = await registerCoach(app);
    const other = await registerCoach(app, {
      email: 'other@ironforge.test',
      slug: 'other-coach',
    });

    const created = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(owner.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Bench cue' },
    });

    const videoId = created.json().id;

    const asOwner = await app.inject({
      method: 'GET',
      url: `/videos/${videoId}`,
      headers: bearer(owner.accessToken),
    });
    const asOther = await app.inject({
      method: 'GET',
      url: `/videos/${videoId}`,
      headers: bearer(other.accessToken),
    });

    expect(asOwner.statusCode).toBe(200);
    expect(asOther.statusCode).toBe(404);
    expect(asOther.json().error.code).toBe('VIDEO_NOT_FOUND');
  });

  it('links a demo and demotes the previous primary', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();

    const first = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'First take' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/vcBig73ojpE', title: 'Second take' },
    });

    for (const video of [first, second]) {
      const linked = await app.inject({
        method: 'POST',
        url: `/exercises/${exerciseId}/demos`,
        headers: bearer(coach.accessToken),
        payload: { videoId: video.json().id, isPrimary: true, coachNote: 'Cotovelo 45 graus' },
      });

      expect(linked.statusCode).toBe(201);
    }

    const demos = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
    });

    const primaries = demos.json().filter((demo: { isPrimary: boolean }) => demo.isPrimary);

    expect(demos.json()).toHaveLength(2);
    expect(primaries).toHaveLength(1);
    expect(primaries[0].title).toBe('Second take');
  });

  it('serves the athlete their own coach demo before the platform one', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();

    const platformVideo = await db
      .insert((await import('../../src/shared/db/schema/index.js')).videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Platform demo',
        status: 'ready',
        youtubeVideoId: 'XSza8hVTlmM',
      })
      .returning({ id: (await import('../../src/shared/db/schema/index.js')).videos.id });

    await db
      .insert((await import('../../src/shared/db/schema/index.js')).exerciseDemos)
      .values({ exerciseId, videoId: platformVideo[0]!.id, isPrimary: true });

    const coachVideo = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Coach demo' },
    });

    await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId: coachVideo.json().id, isPrimary: true },
    });

    const invite = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: {},
    });
    const athlete = await registerAthlete(app, {
      email: 'video-athlete@ironforge.test',
      inviteToken: invite.json().token,
    });

    const demos = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(athlete.accessToken),
    });

    const titles = demos.json().map((demo: { title: string }) => demo.title);

    expect(demos.statusCode).toBe(200);
    expect(titles[0]).toBe('Coach demo');
    expect(titles).toContain('Platform demo');
  });

  it('does not expose another coach demo to an unrelated athlete', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();

    const video = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Private coach demo' },
    });

    await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId: video.json().id },
    });

    const soloAthlete = await registerAthlete(app, { email: 'solo@ironforge.test' });

    const demos = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(soloAthlete.accessToken),
    });

    expect(demos.statusCode).toBe(200);
    expect(demos.json()).toHaveLength(0);
  });

  it('keeps one coach note off another coach athletes when both use a platform video', async () => {
    const schema = await import('../../src/shared/db/schema/index.js');
    const exerciseId = await seedGlobalExercise();

    const [platform] = await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Platform demo',
        status: 'ready',
        youtubeVideoId: 'XSza8hVTlmM',
      })
      .returning({ id: schema.videos.id });

    const coachA = await registerCoach(app, { email: 'a@ironforge.test', slug: 'coach-a' });
    const coachB = await registerCoach(app, { email: 'b@ironforge.test', slug: 'coach-b' });

    for (const [coach, note] of [
      [coachA, 'Pega mais aberta'],
      [coachB, 'Pega mais fechada'],
    ] as const) {
      const linked = await app.inject({
        method: 'POST',
        url: `/exercises/${exerciseId}/demos`,
        headers: bearer(coach.accessToken),
        payload: { videoId: platform!.id, isPrimary: true, coachNote: note },
      });

      expect(linked.statusCode).toBe(201);
    }

    const seenByA = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coachA.accessToken),
    });

    const notes = seenByA.json().map((demo: { coachNote: string | null }) => demo.coachNote);

    expect(notes).toContain('Pega mais aberta');
    expect(notes).not.toContain('Pega mais fechada');
  });

  it('does not let a coach touch the platform demo link', async () => {
    const schema = await import('../../src/shared/db/schema/index.js');
    const exerciseId = await seedGlobalExercise();
    const coach = await registerCoach(app);

    const [platform] = await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Platform demo',
        status: 'ready',
        youtubeVideoId: 'XSza8hVTlmM',
      })
      .returning({ id: schema.videos.id });

    await db
      .insert(schema.exerciseDemos)
      .values({ exerciseId, videoId: platform!.id, coachId: null, isPrimary: true });

    const patched = await app.inject({
      method: 'PATCH',
      url: `/exercises/${exerciseId}/demos/${platform!.id}`,
      headers: bearer(coach.accessToken),
      payload: { coachNote: 'Hijacked note', isPrimary: false },
    });
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/exercises/${exerciseId}/demos/${platform!.id}`,
      headers: bearer(coach.accessToken),
    });

    expect(patched.statusCode).toBe(404);
    expect(deleted.statusCode).toBe(404);

    const [survivor] = await db.select().from(schema.exerciseDemos);

    expect(survivor).toMatchObject({ coachId: null, isPrimary: true, coachNote: null });
  });

  it('names the coach behind their own demo so the app can badge it', async () => {
    const exerciseId = await seedGlobalExercise();
    const coach = await registerCoach(app, { displayName: 'Joao Personal' });

    const video = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Minha execucao' },
    });

    await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId: video.json().id, isPrimary: true },
    });

    const demos = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
    });

    expect(demos.json()[0]).toMatchObject({
      ownedByCoach: true,
      coach: { name: 'Joao Personal' },
    });
  });

  it("lists the coach's own videos or the catalog, never another coach's", async () => {
    const coach = await registerCoach(app);
    const other = await registerCoach(app, { email: 'other@ironforge.test', slug: 'other-coach' });
    await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Mine' },
    });
    await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(other.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'Theirs' },
    });
    await db.insert(videos).values({
      coachId: null,
      source: 'youtube',
      title: 'Catalog',
      status: 'ready',
      youtubeVideoId: 'XSza8hVTlmM',
    });

    const listTitles = async (query: string) => {
      const response = await app.inject({
        method: 'GET',
        url: `/videos?limit=200${query}`,
        headers: bearer(coach.accessToken),
      });
      const body: { items: { title: string; coachId: string | null }[]; total: number } = response.json();
      return body;
    };

    const mine = await listTitles('&owner=mine');
    const catalog = await listTitles('&owner=catalog');

    expect(mine.items.map((video) => video.title)).toEqual(['Mine']);
    expect(mine.total).toBe(1);
    expect(catalog.items.map((video) => video.title)).toContain('Catalog');
    expect(catalog.items.every((video) => video.coachId === null)).toBe(true);
    expect(catalog.total).toBe(catalog.items.length);
    expect((await listTitles('')).items.map((video) => video.title)).not.toContain('Theirs');
  });

  it('refuses to change a platform video', async () => {
    const coach = await registerCoach(app);
    const schema = await import('../../src/shared/db/schema/index.js');

    const [platform] = await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Platform demo',
        status: 'ready',
        youtubeVideoId: 'XSza8hVTlmM',
      })
      .returning({ id: schema.videos.id });

    const response = await app.inject({
      method: 'PATCH',
      url: `/videos/${platform!.id}`,
      headers: bearer(coach.accessToken),
      payload: { title: 'Hijacked' },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('PLATFORM_VIDEO_IMMUTABLE');
  });

  it('unlinks demos when the video is deleted', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();

    const video = await app.inject({
      method: 'POST',
      url: '/videos/youtube',
      headers: bearer(coach.accessToken),
      payload: { url: 'https://youtu.be/rT7DgCr-3pg', title: 'To be deleted' },
    });

    await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId: video.json().id },
    });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/videos/${video.json().id}`,
      headers: bearer(coach.accessToken),
    });

    const demos = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
    });

    expect(deleted.statusCode).toBe(204);
    expect(demos.json()).toHaveLength(0);
  });

  it('requires authentication', async () => {
    const exerciseId = await seedGlobalExercise();

    const response = await app.inject({ method: 'GET', url: `/exercises/${exerciseId}/demos` });

    expect(response.statusCode).toBe(401);
  });

  it("resolves the demo gender filter from the athlete's own preference", async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();
    const schema = await import('../../src/shared/db/schema/index.js');

    const [maleVideo] = await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Male demo',
        status: 'ready',
        youtubeVideoId: 'rT7DgCr-3pg',
        performerGender: 'male',
      })
      .returning({ id: schema.videos.id });
    const [femaleVideo] = await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Female demo',
        status: 'ready',
        youtubeVideoId: 'vcBig73ojpE',
        performerGender: 'female',
      })
      .returning({ id: schema.videos.id });
    const [neutralVideo] = await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Neutral demo',
        status: 'ready',
        youtubeVideoId: 'XSza8hVTlmM',
        performerGender: 'all',
      })
      .returning({ id: schema.videos.id });

    await db.insert(schema.exerciseDemos).values([
      { exerciseId, videoId: maleVideo!.id },
      { exerciseId, videoId: femaleVideo!.id },
      { exerciseId, videoId: neutralVideo!.id },
    ]);

    const invite = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(coach.accessToken),
      payload: {},
    });
    const athlete = await registerAthlete(app, {
      email: 'pref-athlete@ironforge.test',
      inviteToken: invite.json().token,
    });

    await app.inject({
      method: 'PATCH',
      url: '/athletes/me',
      headers: bearer(athlete.accessToken),
      payload: { gender: 'female', videoPerformerPref: 'same' },
    });

    const filtered = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(athlete.accessToken),
    });
    const filteredTitles = filtered
      .json()
      .map((demo: { title: string }) => demo.title)
      .sort();

    expect(filteredTitles).toEqual(['Female demo', 'Neutral demo']);

    const explicit = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos?performerGender=male`,
      headers: bearer(athlete.accessToken),
    });
    const explicitTitles = explicit
      .json()
      .map((demo: { title: string }) => demo.title)
      .sort();
    expect(explicitTitles).toEqual(['Male demo', 'Neutral demo']);

    await app.inject({
      method: 'PATCH',
      url: '/athletes/me',
      headers: bearer(athlete.accessToken),
      payload: { videoPerformerPref: 'any' },
    });

    const anyPref = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(athlete.accessToken),
    });
    expect(anyPref.json()).toHaveLength(3);
  });

  it('does not filter by gender for a coach viewer', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();
    const schema = await import('../../src/shared/db/schema/index.js');

    await db
      .insert(schema.videos)
      .values({
        coachId: null,
        source: 'youtube',
        title: 'Male demo',
        status: 'ready',
        youtubeVideoId: 'rT7DgCr-3pg',
        performerGender: 'male',
      })
      .returning({ id: schema.videos.id })
      .then(([row]) => db.insert(schema.exerciseDemos).values({ exerciseId, videoId: row!.id }));

    const response = await app.inject({
      method: 'GET',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
    });

    expect(response.json()).toHaveLength(1);
  });

  it('returns 404 for demos of an exercise that does not exist', async () => {
    const coach = await registerCoach(app);

    const response = await app.inject({
      method: 'GET',
      url: `/exercises/${randomUUID()}/demos`,
      headers: bearer(coach.accessToken),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('EXERCISE_NOT_FOUND');
  });
});

describe('video edge cases', () => {
  const seedReadyUpload = async (coachId: string, storageKey: string | null) => {
    const [row] = await db
      .insert(videos)
      .values({ coachId, source: 'upload', title: 'Stored cue', status: 'ready', storageKey })
      .returning({ id: videos.id });

    return row!.id;
  };

  const getVideo = (accessToken: string, id: string) =>
    app.inject({ method: 'GET', url: `/videos/${id}`, headers: bearer(accessToken) });

  it('reports a ready upload without a stored file as unavailable', async () => {
    const coach = await registerCoach(app);
    const id = await seedReadyUpload(coach.user.coachId, null);

    const response = await getVideo(coach.accessToken, id);

    expect(response.json().playback).toEqual({
      kind: 'unavailable',
      reason: 'Video has no stored file.',
    });
  });

  it('reports a stored upload as unavailable when object storage is not configured', async () => {
    const coach = await registerCoach(app);
    const id = await seedReadyUpload(coach.user.coachId, `coaches/${coach.user.coachId}/videos/a.mp4`);

    const response = await getVideo(coach.accessToken, id);

    expect(response.json().playback).toEqual({
      kind: 'unavailable',
      reason: 'Object storage is not configured.',
    });
  });

  it('renames a video without touching its verification', async () => {
    const coach = await registerCoach(app);
    const id = await seedReadyUpload(coach.user.coachId, null);

    const response = await app.inject({
      method: 'PATCH',
      url: `/videos/${id}`,
      headers: bearer(coach.accessToken),
      payload: { title: 'Renamed cue' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().title).toBe('Renamed cue');
  });

  it('keeps the untouched field of a demo link on a partial update', async () => {
    const coach = await registerCoach(app);
    const exerciseId = await seedGlobalExercise();
    const videoId = await seedReadyUpload(coach.user.coachId, null);
    await app.inject({
      method: 'POST',
      url: `/exercises/${exerciseId}/demos`,
      headers: bearer(coach.accessToken),
      payload: { videoId, isPrimary: true, coachNote: 'Brace first' },
    });
    const patchDemo = (payload: Record<string, unknown>) =>
      app.inject({
        method: 'PATCH',
        url: `/exercises/${exerciseId}/demos/${videoId}`,
        headers: bearer(coach.accessToken),
        payload,
      });

    const noteOnly = await patchDemo({ coachNote: 'Knees out' });
    const primaryOnly = await patchDemo({ isPrimary: false });

    expect(noteOnly.json()).toMatchObject({ isPrimary: true, coachNote: 'Knees out' });
    expect(primaryOnly.json()).toMatchObject({ isPrimary: false, coachNote: 'Knees out' });
  });
});
