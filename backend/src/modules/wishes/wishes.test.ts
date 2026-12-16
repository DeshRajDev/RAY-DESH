import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  WISH_IMAGE_URL,
  WISH_MESSAGE_1,
  WISH_MESSAGE_2,
  WISH_MESSAGE_3,
} from './wishes.data';
import {
  buildWishIdempotencyKey,
  getScheduledAtIST,
  getScheduledTimeLabel,
} from './wishes.service';

describe('Wishes module', () => {
  it('uses the existing Rays-wish.png file in public/Wishes', () => {
    expect(WISH_IMAGE_URL).toBe('/Wishes/Rays-wish.png');
    const filePath = path.resolve(__dirname, '../../../../public/Wishes/Rays-wish.png');
    expect(fs.existsSync(filePath)).toBe(true);
  });

  it('computes exact 11:11 AM and 11:11 PM Asia/Kolkata timestamps', () => {
    const morning = getScheduledAtIST('2026-12-16', 'morning');
    const night = getScheduledAtIST('2026-12-16', 'night');

    expect(morning.toISOString()).toBe('2026-12-16T05:41:00.000Z'); // 11:11 AM IST
    expect(night.toISOString()).toBe('2026-12-16T17:41:00.000Z'); // 11:11 PM IST
    expect(getScheduledTimeLabel('morning')).toBe('11:11 AM');
    expect(getScheduledTimeLabel('night')).toBe('11:11 PM');
  });

  it('builds deterministic idempotency keys per date, slot, and sequenceOrder', () => {
    expect(buildWishIdempotencyKey('2026-12-16', 'morning', 1)).toBe('2026-12-16-morning-1');
    expect(buildWishIdempotencyKey('2026-12-16', 'night', 1)).toBe('2026-12-16-night-1');
    expect(buildWishIdempotencyKey('2026-10-10', 'morning', 2)).toBe('2026-10-10-morning-2');
  });

  it('preserves progressive line breaks and emojis in all 3 wish messages', () => {
    expect(WISH_MESSAGE_1).toContain('Wish guaranteed.. 🧿🪞🫂❤👣');
    expect(WISH_MESSAGE_2.split('\n')[0]).toBe('11::11');
    expect(WISH_MESSAGE_2).toContain('I LOVE YOU SO MUCH RAY.... 🧿❤🌏🫂');
    expect(WISH_MESSAGE_3).toContain('11:11🧿🫀🫂🤲🏻🫂🤞🏻🧿💎🎀 wish guaranteed...🤞🏻');
  });
});
