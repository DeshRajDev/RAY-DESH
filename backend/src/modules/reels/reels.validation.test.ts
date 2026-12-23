import { describe, expect, it } from 'vitest';
import { parseAndValidateReelUrl } from './reels.validation';

describe('parseAndValidateReelUrl', () => {
  it('validates Instagram Reels and Posts', () => {
    const res = parseAndValidateReelUrl('https://www.instagram.com/reel/CxYz123AbC/');
    expect(res.valid).toBe(true);
    expect(res.data?.platform).toBe('instagram');
    expect(res.data?.shortcode).toBe('CxYz123AbC');
  });

  it('validates YouTube Shorts and YouTube videos', () => {
    const shorts = parseAndValidateReelUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    expect(shorts.valid).toBe(true);
    expect(shorts.data?.platform).toBe('youtube');
    expect(shorts.data?.shortcode).toBe('dQw4w9WgXcQ');

    const yt = parseAndValidateReelUrl('https://youtu.be/dQw4w9WgXcQ');
    expect(yt.valid).toBe(true);
    expect(yt.data?.platform).toBe('youtube');
  });

  it('rejects insecure and unsupported URLs', () => {
    expect(parseAndValidateReelUrl('http://www.instagram.com/reel/abc/').valid).toBe(false);
    expect(parseAndValidateReelUrl('https://example.com/video').valid).toBe(false);
  });
});
