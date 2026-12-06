/// <reference path="../../declarations.d.ts" />
/// <reference path="../declarations.d.ts" />
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { requireDeshAdmin } from '../src/middleware/authorize';
import {
  DAILY_THOUGHT_QUOTES as BACKEND_QUOTES,
  TOTAL_DAILY_THOUGHT_DAYS,
} from '../src/modules/daily-thoughts/daily-thoughts.data';
import {
  findInformalAddressingViolations,
  formatYMDLong,
  getISTWallClock,
  getJourneyDayNumber,
  getNextUnlockAt,
  getScheduledAtIST9AM,
  getScheduledDateForDay,
} from '../src/modules/daily-thoughts/daily-thoughts.utils';
import { DAILY_THOUGHT_QUOTES as FRONTEND_QUOTES } from '../../src/constants/daily-thoughts';

describe('70 Days of Us — Daily Love Thoughts (Respectful Language & Admin Permissions)', () => {
  const JOURNEY_START = '2026-09-28';
  const app = createApp();

  it('contains all 70 unique quotes with exact Day 70 title/quote and frontend/backend parity', () => {
    expect(TOTAL_DAILY_THOUGHT_DAYS).toBe(70);
    expect(BACKEND_QUOTES).toHaveLength(70);
    expect(FRONTEND_QUOTES).toHaveLength(70);

    const seenDays = new Set<number>();
    const seenQuotes = new Set<string>();

    for (let i = 0; i < 70; i++) {
      const b = BACKEND_QUOTES[i];
      const f = FRONTEND_QUOTES[i];
      expect(b.dayNumber).toBe(i + 1);
      expect(f.dayNumber).toBe(i + 1);
      expect(b.title || '').toBe(f.title || '');
      expect(b.quote).toBe(f.quote);
      expect(b.quote.trim().length).toBeGreaterThan(10);
      seenDays.add(b.dayNumber);
      seenQuotes.add(b.quote);
    }

    expect(seenDays.size).toBe(70);
    expect(seenQuotes.size).toBe(70);

    expect(BACKEND_QUOTES[69].title).toBe('Aaj pehli baar doori sach lagi...');
    expect(BACKEND_QUOTES[69].quote).toBe(
      '70 din beet gaye, aur aaj pehli baar dil ko sach mein laga ki shayad hum ek doosre se door ho rahe hain...\n\nAaj samajh aa raha hai ki har baar apni zid par ade rehna zaroori nahi hota. Kabhi-kabhi apni baat manwane ki koshish mein hum us insaan ka dil dukha dete hain, jise hum duniya mein sabse zyada apna maante hain.\n\nHamare beech jo bhi hua, usmein meri galtiyon aur meri zid ka bhi hissa tha. Kaash us waqt main thoda ruk jaata, aapki baat samajhta, gusse ki jagah aapke ehsaason ko samajhne ki koshish karta.\n\nMujhe nahi pata aapke dil mein ab mere liye kitni jagah baaki hai, lekin itna zaroor jaanta hoon ki aap mere liye aaj bhi utni hi khaas hain.\n\nMain un lamhon ko badal nahi sakta, lekin apne aap ko behtar zaroor bana sakta hoon. Main sirf aapko wapas paane ke liye nahi, balki aapke saath ek aisa rishta jeene ke liye badalna chahta hoon jahan meri zid se zyada aapke ehsaason ki kadar ho.\n\n70 din ki kahaani mein aaj ek mushkil din hai, lekin meri mohabbat mein aapki jagah aaj bhi wahi hai.\n\nI am sorry, bcu. I love you endlessly. ❤️'
    );
  });

  it('passes complete respectful language audit across all 70 titles and quotes without false positives', () => {
    for (const entry of BACKEND_QUOTES) {
      expect(findInformalAddressingViolations(entry.title || '')).toEqual([]);
      expect(findInformalAddressingViolations(entry.quote)).toEqual([]);
    }

    // Word-boundary check: must catch informal words, must not flag unrelated English words
    expect(findInformalAddressingViolations('Tum aur tera pyaar, tujhe dekha')).toEqual([
      'tum',
      'tera',
      'tujhe',
    ]);
    expect(
      findInformalAddressingViolations('Our future nature and material picture are tumbling nicely.')
    ).toEqual([]);
  });

  it('maps Days 63–70 accurately to 29 November – 6 December 2026 at 9:00 AM Asia/Kolkata', () => {
    expect(getScheduledDateForDay(1, JOURNEY_START)).toBe('2026-09-28');
    expect(getScheduledDateForDay(63, JOURNEY_START)).toBe('2026-11-29');
    expect(getScheduledDateForDay(64, JOURNEY_START)).toBe('2026-11-30');
    expect(getScheduledDateForDay(65, JOURNEY_START)).toBe('2026-12-01');
    expect(getScheduledDateForDay(66, JOURNEY_START)).toBe('2026-12-02');
    expect(getScheduledDateForDay(67, JOURNEY_START)).toBe('2026-12-03');
    expect(getScheduledDateForDay(68, JOURNEY_START)).toBe('2026-12-04');
    expect(getScheduledDateForDay(69, JOURNEY_START)).toBe('2026-12-05');
    expect(getScheduledDateForDay(70, JOURNEY_START)).toBe('2026-12-06');

    expect(formatYMDLong('2026-11-29')).toBe('29 November 2026');
    expect(formatYMDLong('2026-12-06')).toBe('6 December 2026');
    expect(getJourneyDayNumber('2026-12-06', JOURNEY_START)).toBe(70);

    const unlock70 = getScheduledAtIST9AM('2026-12-06');
    expect(unlock70.toISOString()).toBe('2026-12-06T03:30:00.000Z');

    const istClock = getISTWallClock(unlock70);
    expect(istClock.ymd).toBe('2026-12-06');
    expect(istClock.hour).toBe(9);
    expect(istClock.minute).toBe(0);
  });

  it('keeps future thoughts locked before 9:00 AM IST and unlocks at 9:00 AM IST', () => {
    const before9AM = new Date('2026-12-06T08:59:59+05:30');
    const at9AM = new Date('2026-12-06T09:00:00+05:30');

    expect(getNextUnlockAt(JOURNEY_START, before9AM)?.toISOString()).toBe('2026-12-06T03:30:00.000Z');
    expect(getNextUnlockAt(JOURNEY_START, at9AM)).toBeNull();

    let unlockedBefore9AM = 0;
    let unlockedAt9AM = 0;
    for (let day = 1; day <= TOTAL_DAILY_THOUGHT_DAYS; day++) {
      const scheduledAt = getScheduledAtIST9AM(getScheduledDateForDay(day, JOURNEY_START));
      if (before9AM.getTime() >= scheduledAt.getTime()) unlockedBefore9AM++;
      if (at9AM.getTime() >= scheduledAt.getTime()) unlockedAt9AM++;
    }

    expect(unlockedBefore9AM).toBe(69);
    expect(unlockedAt9AM).toBe(70);
  });

  it('requires authentication on daily-thoughts read and write endpoints', async () => {
    const resToday = await request(app).get('/api/v1/daily-thoughts/today');
    expect(resToday.status).toBe(401);

    const resAll = await request(app).get('/api/v1/daily-thoughts');
    expect(resAll.status).toBe(401);

    const resPatch = await request(app).patch('/api/v1/daily-thoughts/70').send({ quote: 'Aap khaas hain' });
    expect(resPatch.status).toBe(401);

    const resPost = await request(app)
      .post('/api/v1/daily-thoughts')
      .send({ dayNumber: 71, quote: 'Aapki muskurahat sukoon hai' });
    expect(resPost.status).toBe(401);
  });

  it('grants admin edit/create permission only to Desh (partner1) and denies Ray (partner2)', () => {
    const deshId = new mongoose.Types.ObjectId();
    const rayId = new mongoose.Types.ObjectId();
    const coupleObj = {
      id: new mongoose.Types.ObjectId().toString(),
      _id: new mongoose.Types.ObjectId(),
      partner1Id: deshId,
      partner2Id: rayId,
      anniversaryDate: '2026-09-27T00:00:00.000Z',
      relationshipStartDate: '2026-09-27T00:00:00.000Z',
      theme: 'dark' as const,
      customTitle: 'Ray',
      soundEnabled: true,
      privacyPinEnabled: false,
    };

    const makeRes = () => {
      const res: any = {
        statusCode: 200,
        body: null,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        json(payload: any) {
          this.body = payload;
          return this;
        },
      };
      return res;
    };

    // Desh -> allowed
    const deshNext = vi.fn();
    const deshRes = makeRes();
    requireDeshAdmin(
      {
        user: { id: deshId.toString(), _id: deshId, name: 'Desh', role: 'partner1' } as any,
        couple: coupleObj,
      } as any,
      deshRes,
      deshNext
    );
    expect(deshNext).toHaveBeenCalledTimes(1);

    // Ray -> 403 Forbidden
    const rayNext = vi.fn();
    const rayRes = makeRes();
    requireDeshAdmin(
      {
        user: { id: rayId.toString(), _id: rayId, name: 'Ray', role: 'partner2' } as any,
        couple: coupleObj,
      } as any,
      rayRes,
      rayNext
    );
    expect(rayNext).not.toHaveBeenCalled();
    expect(rayRes.statusCode).toBe(403);
    expect(rayRes.body?.error?.code).toBe('FORBIDDEN');
  });
});
