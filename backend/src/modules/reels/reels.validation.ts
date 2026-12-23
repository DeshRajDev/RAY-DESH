export interface ParsedReelUrl {
  platform: 'instagram' | 'facebook' | 'youtube';
  shortcode?: string;
  sourceUrl: string;
}

export function parseAndValidateReelUrl(inputUrl: string): {
  valid: boolean;
  data?: ParsedReelUrl;
  error?: string;
} {
  if (!inputUrl || typeof inputUrl !== 'string') {
    return { valid: false, error: 'URL is required' };
  }

  const trimmed = inputUrl.trim();

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'URL must use secure HTTPS protocol' };
  }

  const host = parsed.hostname.toLowerCase();

  // Instagram Reels / Posts
  if (
    host === 'instagram.com' ||
    host === 'www.instagram.com' ||
    host === 'm.instagram.com' ||
    host.endsWith('.instagram.com')
  ) {
    const pathname = parsed.pathname;
    const reelMatch = pathname.match(/\/(?:reel|reels)\/([a-zA-Z0-9_-]+)/i);
    const postMatch = pathname.match(/\/p\/([a-zA-Z0-9_-]+)/i);
    const shortcode = reelMatch ? reelMatch[1] : postMatch ? postMatch[1] : undefined;

    if (!shortcode) {
      return {
        valid: false,
        error: 'Please provide a valid Instagram Reel or Post link (e.g., https://www.instagram.com/reel/CODE/)',
      };
    }

    return {
      valid: true,
      data: {
        platform: 'instagram',
        shortcode,
        sourceUrl: trimmed,
      },
    };
  }

  // Facebook Videos / Reels
  if (
    host === 'facebook.com' ||
    host === 'www.facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'web.facebook.com' ||
    host === 'fb.watch' ||
    host.endsWith('.facebook.com')
  ) {
    const pathname = parsed.pathname;
    const fbVideoMatch = pathname.match(/\/(?:videos|reel|watch)\/([0-9a-zA-Z_-]+)/i);
    const vParam = parsed.searchParams.get('v');
    const shortcode = fbVideoMatch ? fbVideoMatch[1] : vParam || undefined;

    return {
      valid: true,
      data: {
        platform: 'facebook',
        shortcode,
        sourceUrl: trimmed,
      },
    };
  }

  // YouTube Shorts & Videos
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  ) {
    let videoId: string | undefined;
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) videoId = seg;
    } else {
      const shortsMatch = parsed.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
      const embedMatch = parsed.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
      const vParam = parsed.searchParams.get('v');
      if (shortsMatch) videoId = shortsMatch[1];
      else if (embedMatch) videoId = embedMatch[1];
      else if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) videoId = vParam;
    }

    if (!videoId) {
      return {
        valid: false,
        error: 'Please provide a valid YouTube Shorts or YouTube video link',
      };
    }

    return {
      valid: true,
      data: {
        platform: 'youtube',
        shortcode: videoId,
        sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      },
    };
  }

  return {
    valid: false,
    error: 'Unsupported platform. Supported: Instagram Reels/Posts, YouTube Shorts/Videos, and Facebook videos.',
  };
}
