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

export function youtubeUrls(videoId: string) {
  return {
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}
