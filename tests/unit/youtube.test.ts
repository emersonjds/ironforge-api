import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkYoutubeEmbeddable, extractYoutubeVideoId } from '../../src/shared/storage/youtube.js';

const VIDEO_ID = 'dQw4w9WgXcQ';

describe('extractYoutubeVideoId', () => {
  it.each([
    [VIDEO_ID, VIDEO_ID],
    [`https://www.youtube.com/watch?v=${VIDEO_ID}`, VIDEO_ID],
    [`m.youtube.com/watch?v=${VIDEO_ID}`, VIDEO_ID],
    [`https://youtu.be/${VIDEO_ID}`, VIDEO_ID],
    [`https://www.youtube-nocookie.com/embed/${VIDEO_ID}`, VIDEO_ID],
    [`https://youtube.com/shorts/${VIDEO_ID}`, VIDEO_ID],
  ])('reads the id from %s', (input, expected) => {
    expect(extractYoutubeVideoId(input)).toBe(expected);
  });

  it.each([
    'not a url at all',
    `https://vimeo.com/watch?v=${VIDEO_ID}`,
    'https://youtu.be/',
    'https://youtu.be/short',
    'https://youtube.com/watch',
    'https://youtube.com/watch?v=short',
    'https://youtube.com/embed',
    'https://youtube.com/embed/short',
    `https://youtube.com/channel/${VIDEO_ID}`,
    'https://youtube.com/',
  ])('answers null for %s', (input) => {
    expect(extractYoutubeVideoId(input)).toBeNull();
  });
});

describe('checkYoutubeEmbeddable', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubFetch = (...responses: Response[]) => {
    const fetchMock = vi.fn<typeof fetch>();
    responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
    vi.stubGlobal('fetch', fetchMock);
  };

  it('rejects a video oEmbed does not know', async () => {
    stubFetch(new Response('', { status: 404 }));

    expect(await checkYoutubeEmbeddable(VIDEO_ID)).toEqual({ embeddable: false });
  });

  it('rejects a video whose owner blocked embedding', async () => {
    stubFetch(
      Response.json({ title: 'Squat' }),
      new Response('{"playableInEmbed":false}'),
    );

    expect(await checkYoutubeEmbeddable(VIDEO_ID)).toEqual({ embeddable: false });
  });

  it('accepts a video with an untitled oEmbed when the watch page is unreachable', async () => {
    stubFetch(Response.json({}), new Response('', { status: 429 }));

    expect(await checkYoutubeEmbeddable(VIDEO_ID)).toEqual({ embeddable: true, title: '' });
  });

  it('accepts a playable video with its title', async () => {
    stubFetch(Response.json({ title: 'Squat' }), new Response('{"playableInEmbed":true}'));

    expect(await checkYoutubeEmbeddable(VIDEO_ID)).toEqual({ embeddable: true, title: 'Squat' });
  });

  it('fails open when the network is down', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));

    expect(await checkYoutubeEmbeddable(VIDEO_ID)).toEqual({ embeddable: true, title: '' });
  });
  it('fails open when the watch page exceeds the byte cap', async () => {
    const oversizedPage = 'x'.repeat(1_100_000) + '"playableInEmbed":false';
    stubFetch(Response.json({ title: 'Squat' }), new Response(oversizedPage));

    expect(await checkYoutubeEmbeddable(VIDEO_ID)).toEqual({ embeddable: true, title: '' });
  });
});
