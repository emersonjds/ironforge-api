const YOUTUBE_ID = /^[\w-]{11}$/;

const ALLOWED_HOSTS = new Set(['youtube.com', 'youtube-nocookie.com', 'youtu.be']);
const PATH_PREFIXES_WITH_ID = new Set(['embed', 'shorts', 'v', 'live']);

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    try {
      return new URL(`https://${value}`);
    } catch {
      return null;
    }
  }
}

function hostnameWithoutWww(url: URL): string {
  return url.hostname.replace(/^www\.|^m\./, '');
}

export function extractYoutubeVideoId(input: string): string | null {
  const value = input.trim();

  if (YOUTUBE_ID.test(value)) {
    return value;
  }

  const url = parseUrl(value);

  if (!url || !ALLOWED_HOSTS.has(hostnameWithoutWww(url))) {
    return null;
  }

  if (hostnameWithoutWww(url) === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && YOUTUBE_ID.test(id) ? id : null;
  }

  const [firstSegment, secondSegment] = url.pathname.split('/').filter(Boolean);

  if (firstSegment === 'watch') {
    const id = url.searchParams.get('v');
    return id && YOUTUBE_ID.test(id) ? id : null;
  }

  if (firstSegment && PATH_PREFIXES_WITH_ID.has(firstSegment) && secondSegment) {
    return YOUTUBE_ID.test(secondSegment) ? secondSegment : null;
  }

  return null;
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const WATCH_PAGE_BYTE_CAP = 1_048_576;

const readCappedText = async (response: Response): Promise<string> => {
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;

  for await (const chunk of response.body ?? []) {
    receivedBytes += chunk.byteLength;

    if (receivedBytes > WATCH_PAGE_BYTE_CAP) {
      throw new Error('Watch page exceeds the byte cap.');
    }

    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf8');
};

export type YoutubeCheck = { embeddable: true; title: string } | { embeddable: false };

/**
 * Two checks, because neither is enough alone. oEmbed catches private and deleted
 * videos but answers 200 for videos whose owner blocked embedding — those only fail
 * in front of the athlete, inside the player. The watch page carries
 * `playableInEmbed`, which is the flag that decides whether the video plays in the app.
 */
export async function checkYoutubeEmbeddable(videoId: string): Promise<YoutubeCheck> {
  try {
    const oembed = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      { signal: AbortSignal.timeout(5000) },
    );

    if (!oembed.ok) {
      return { embeddable: false };
    }

    const payload = (await oembed.json()) as { title?: string };
    const title = payload.title ?? '';

    const watch = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: { 'user-agent': BROWSER_USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });

    if (watch.ok && (await readCappedText(watch)).includes('"playableInEmbed":false')) {
      return { embeddable: false };
    }

    return { embeddable: true, title };
  } catch {
    // Fails open on purpose: our own network being down must not stop a coach
    // from cataloguing a video. The periodic revalidation catches it later.
    return { embeddable: true, title: '' };
  }
}

export function youtubeUrls(videoId: string) {
  return {
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}
