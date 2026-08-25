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

export type YoutubeCheck = { embeddable: true; title: string } | { embeddable: false };

/**
 * oEmbed answers non-2xx for private, deleted and non-embeddable videos, needs no
 * API key and has no quota. Without it a broken video only fails in front of the athlete.
 */
export async function checkYoutubeEmbeddable(videoId: string): Promise<YoutubeCheck> {
  const endpoint = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;

  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });

    if (!response.ok) {
      return { embeddable: false };
    }

    const payload = (await response.json()) as { title?: string };

    return { embeddable: true, title: payload.title ?? '' };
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
