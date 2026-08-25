const YOUTUBE_ID = /^[\w-]{11}$/;

const PATTERNS = [
  /(?:youtube\.com|youtube-nocookie\.com)\/watch\?(?:.*&)?v=([\w-]{11})/,
  /youtu\.be\/([\w-]{11})/,
  /(?:youtube\.com|youtube-nocookie\.com)\/embed\/([\w-]{11})/,
  /(?:youtube\.com|youtube-nocookie\.com)\/shorts\/([\w-]{11})/,
  /(?:youtube\.com|youtube-nocookie\.com)\/v\/([\w-]{11})/,
  /(?:youtube\.com|youtube-nocookie\.com)\/live\/([\w-]{11})/,
];

export function extractYoutubeVideoId(input: string): string | null {
  const value = input.trim();

  if (YOUTUBE_ID.test(value)) {
    return value;
  }

  for (const pattern of PATTERNS) {
    const match = pattern.exec(value);

    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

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

    if (watch.ok && (await watch.text()).includes('"playableInEmbed":false')) {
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
