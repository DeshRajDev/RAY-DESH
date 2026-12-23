import { describe, expect, it } from 'vitest';
import { parseMusicUrl } from './music-link.service';

describe('parseMusicUrl', () => {
  it('parses YouTube Music links', () => {
    const res = parseMusicUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(res.valid).toBe(true);
    expect(res.platform).toBe('youtube_music');
    expect(res.trackId).toBe('dQw4w9WgXcQ');
  });

  it('parses standard YouTube and youtu.be links', () => {
    const a = parseMusicUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    const b = parseMusicUrl('https://youtu.be/dQw4w9WgXcQ');
    expect(a.valid).toBe(true);
    expect(a.platform).toBe('youtube');
    expect(b.valid).toBe(true);
    expect(b.trackId).toBe('dQw4w9WgXcQ');
  });

  it('parses Spotify track links and rejects playlist/album links', () => {
    const ok = parseMusicUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');
    expect(ok.valid).toBe(true);
    expect(ok.platform).toBe('spotify');
    expect(ok.trackId).toBe('4cOdK2wGLETKBW3PvgPWqT');

    const bad = parseMusicUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
    expect(bad.valid).toBe(false);
  });

  it('parses SoundCloud and Jamendo track links', () => {
    const sc = parseMusicUrl('https://soundcloud.com/artist-name/track-name');
    expect(sc.valid).toBe(true);
    expect(sc.platform).toBe('soundcloud');

    const jam = parseMusicUrl('https://www.jamendo.com/track/123456/romantic-song');
    expect(jam.valid).toBe(true);
    expect(jam.platform).toBe('jamendo');
    expect(jam.trackId).toBe('123456');
  });

  it('rejects non-HTTPS and unsupported URLs', () => {
    expect(parseMusicUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ').valid).toBe(false);
    expect(parseMusicUrl('https://example.com/song').valid).toBe(false);
  });
});
