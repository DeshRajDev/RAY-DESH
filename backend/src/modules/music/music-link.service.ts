import crypto from 'crypto';
import { env } from '../../config/env';
import { redisService } from '../../services/redis.service';
import { youtubeService } from './youtube.service';

export type MusicLinkPlatform = 'youtube' | 'youtube_music' | 'spotify' | 'soundcloud' | 'jamendo';

export interface ResolvedMusicLink {
  platform: MusicLinkPlatform;
  providerTrackId: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl: string;
  duration: number;
  audioUrl?: string;
  embedUrl?: string;
  shareUrl: string;
  playableInApp: boolean;
  playbackType: 'youtube' | 'audio' | 'embed' | 'unavailable';
  playbackNote?: string;
}

const DEFAULT_COVER =
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80';

function extractYouTubeId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
  }
  const v = parsed.searchParams.get('v');
  if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

  const shortsMatch = parsed.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
  if (shortsMatch) return shortsMatch[1];

  const embedMatch = parsed.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
  if (embedMatch) return embedMatch[1];

  return null;
}

export function parseMusicUrl(inputUrl: string): {
  valid: boolean;
  platform?: MusicLinkPlatform;
  trackId?: string;
  canonicalUrl?: string;
  error?: string;
} {
  if (!inputUrl || typeof inputUrl !== 'string') {
    return { valid: false, error: 'Music URL is required' };
  }

  const trimmed = inputUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS music links are supported' };
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube / YouTube Music
  if (
    host === 'music.youtube.com' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  ) {
    const videoId = extractYouTubeId(parsed);
    if (!videoId) {
      return { valid: false, error: 'Could not extract a valid YouTube video/track ID from this link' };
    }
    const isYtMusic = host === 'music.youtube.com';
    return {
      valid: true,
      platform: isYtMusic ? 'youtube_music' : 'youtube',
      trackId: videoId,
      canonicalUrl: isYtMusic
        ? `https://music.youtube.com/watch?v=${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  // Spotify Track
  if (host === 'open.spotify.com') {
    const match = parsed.pathname.match(/\/track\/([a-zA-Z0-9]+)/);
    if (!match) {
      return {
        valid: false,
        error: 'Only individual Spotify track links (open.spotify.com/track/...) are supported',
      };
    }
    const trackId = match[1];
    return {
      valid: true,
      platform: 'spotify',
      trackId,
      canonicalUrl: `https://open.spotify.com/track/${trackId}`,
    };
  }

  // SoundCloud Track
  if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return { valid: false, error: 'Please paste a direct SoundCloud track link (soundcloud.com/artist/track)' };
    }
    const canonical = `https://soundcloud.com/${parts[0]}/${parts[1]}`;
    return {
      valid: true,
      platform: 'soundcloud',
      trackId: `${parts[0]}/${parts[1]}`,
      canonicalUrl: canonical,
    };
  }

  // Jamendo Track
  if (host === 'www.jamendo.com' || host === 'jamendo.com') {
    const match = parsed.pathname.match(/\/track\/(\d+)/);
    if (!match) {
      return { valid: false, error: 'Please paste a direct Jamendo track link (jamendo.com/track/...)' };
    }
    const trackId = match[1];
    return {
      valid: true,
      platform: 'jamendo',
      trackId,
      canonicalUrl: `https://www.jamendo.com/track/${trackId}`,
    };
  }

  return {
    valid: false,
    error: 'Unsupported platform. Supported: YouTube, YouTube Music, Spotify tracks, SoundCloud tracks, and Jamendo tracks.',
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveMusicLink(inputUrl: string): Promise<ResolvedMusicLink> {
  const parsed = parseMusicUrl(inputUrl);
  if (!parsed.valid || !parsed.platform || !parsed.trackId || !parsed.canonicalUrl) {
    throw new Error(parsed.error || 'Invalid music link');
  }

  const cacheHash = crypto.createHash('sha1').update(parsed.canonicalUrl).digest('hex');
  const cacheKey = redisService.key('music', 'link', cacheHash);
  const cached = await redisService.getJson<ResolvedMusicLink>(cacheKey);
  if (cached) {
    return cached;
  }

  let resolved: ResolvedMusicLink;

  if (parsed.platform === 'youtube' || parsed.platform === 'youtube_music') {
    let ytMeta = null;
    if (youtubeService.isConfigured()) {
      try {
        ytMeta = await youtubeService.getVideoDetails(parsed.trackId);
      } catch {
        ytMeta = null;
      }
    }

    if (!ytMeta) {
      const oembed = await fetchJsonWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.trackId}`)}&format=json`
      );
      resolved = {
        platform: parsed.platform,
        providerTrackId: parsed.trackId,
        title: oembed?.title || 'YouTube Track',
        artist: oembed?.author_name || 'YouTube Artist',
        coverUrl: oembed?.thumbnail_url || `https://i.ytimg.com/vi/${parsed.trackId}/hqdefault.jpg`,
        duration: 180,
        audioUrl: `https://www.youtube.com/embed/${parsed.trackId}`,
        embedUrl: `https://www.youtube.com/embed/${parsed.trackId}`,
        shareUrl: parsed.canonicalUrl,
        playableInApp: true,
        playbackType: 'youtube',
      };
    } else {
      resolved = {
        platform: parsed.platform,
        providerTrackId: parsed.trackId,
        title: ytMeta.title,
        artist: ytMeta.artist || 'YouTube Artist',
        coverUrl: ytMeta.coverUrl || `https://i.ytimg.com/vi/${parsed.trackId}/hqdefault.jpg`,
        duration: ytMeta.duration || 180,
        audioUrl: `https://www.youtube.com/embed/${parsed.trackId}`,
        embedUrl: `https://www.youtube.com/embed/${parsed.trackId}`,
        shareUrl: parsed.canonicalUrl,
        playableInApp: true,
        playbackType: 'youtube',
      };
    }
  } else if (parsed.platform === 'spotify') {
    const oembed = await fetchJsonWithTimeout(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}`
    );
    if (!oembed) {
      throw new Error('Could not load metadata for this Spotify track. It may be private or unavailable.');
    }
    resolved = {
      platform: 'spotify',
      providerTrackId: parsed.trackId,
      title: oembed.title || 'Spotify Track',
      artist: 'Spotify',
      coverUrl: oembed.thumbnail_url || DEFAULT_COVER,
      duration: 180,
      embedUrl: `https://open.spotify.com/embed/track/${parsed.trackId}?utm_source=generator&theme=0`,
      shareUrl: parsed.canonicalUrl,
      playableInApp: true,
      playbackType: 'embed',
      playbackNote:
        'Uses Spotify official embed player. Full playback depends on your Spotify login; otherwise Spotify plays a preview.',
    };
  } else if (parsed.platform === 'soundcloud') {
    const oembed = await fetchJsonWithTimeout(
      `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(parsed.canonicalUrl)}`
    );
    if (!oembed) {
      throw new Error('This SoundCloud track is unavailable or does not permit embedding.');
    }
    const embedUrl = `https://w.soundcloud.com/player/?url=${encodeURIComponent(
      parsed.canonicalUrl
    )}&color=%23111111&auto_play=false&hide_related=true&show_comments=false&show_user=true&visual=true`;

    resolved = {
      platform: 'soundcloud',
      providerTrackId: parsed.trackId,
      title: oembed.title || 'SoundCloud Track',
      artist: oembed.author_name || 'SoundCloud Artist',
      coverUrl: oembed.thumbnail_url || DEFAULT_COVER,
      duration: 180,
      embedUrl,
      shareUrl: parsed.canonicalUrl,
      playableInApp: true,
      playbackType: 'embed',
      playbackNote: 'Uses SoundCloud official embedded player.',
    };
  } else {
    // Jamendo
    const clientId = env.JAMENDO_CLIENT_ID || process.env.JAMENDO_CLIENT_ID;
    let track: any = null;
    if (clientId) {
      const jam = await fetchJsonWithTimeout(
        `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}&format=json&id=${encodeURIComponent(parsed.trackId)}`
      );
      track = jam?.results?.[0] || null;
    }

    if (!track) {
      throw new Error(
        clientId
          ? 'Jamendo track not found or unavailable.'
          : 'Jamendo API client ID is not configured on this server.'
      );
    }

    resolved = {
      platform: 'jamendo',
      providerTrackId: parsed.trackId,
      title: track.name || 'Jamendo Track',
      artist: track.artist_name || 'Jamendo Artist',
      album: track.album_name || '',
      coverUrl: track.album_image || track.image || DEFAULT_COVER,
      duration: Number(track.duration) || 180,
      audioUrl: track.audio || undefined,
      shareUrl: track.shareurl || parsed.canonicalUrl,
      playableInApp: Boolean(track.audio),
      playbackType: track.audio ? 'audio' : 'unavailable',
      playbackNote: track.audio ? undefined : 'Audio stream unavailable for this Jamendo track.',
    };
  }

  void redisService.setJson(cacheKey, resolved, 3600);
  return resolved;
}
