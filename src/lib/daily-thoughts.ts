import { IST_OFFSET_MS } from '@/lib/birthday-ist';
import { DAILY_THOUGHT_QUOTES, TOTAL_DAILY_THOUGHT_DAYS } from '@/constants/daily-thoughts';
import { DailyThought, DailyThoughtsCollectionResponse } from '@/types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const DEFAULT_JOURNEY_START_DATE =
  process.env.NEXT_PUBLIC_DAILY_THOUGHTS_START_DATE || '2026-09-28';

function parseYMD(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    return { year: 2026, month: 9, day: 28 };
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function getISTYMD(referenceDate: Date = new Date()): string {
  const shifted = new Date(referenceDate.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addDaysToYMD(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYMD(ymd);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function diffDaysBetweenYMD(targetYMD: string, startYMD: string): number {
  const a = parseYMD(targetYMD);
  const b = parseYMD(startYMD);
  return Math.round(
    (Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / MS_PER_DAY
  );
}

export function getScheduledAtIST9AM(scheduledDateYMD: string): Date {
  return new Date(`${scheduledDateYMD}T09:00:00+05:30`);
}

export function formatYMDLong(ymd: string): string {
  const { year, month, day } = parseYMD(ymd);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Offline/local IST fallback that mirrors the backend 9:00 AM IST unlock rules
 * and never exposes future quotes.
 */
export function buildLocalDailyThoughtsFallback(
  referenceDate: Date = new Date(),
  journeyStartDate: string = DEFAULT_JOURNEY_START_DATE
): DailyThoughtsCollectionResponse {
  const todayISTDate = getISTYMD(referenceDate);
  const rawDay = diffDaysBetweenYMD(todayISTDate, journeyStartDate) + 1;
  const currentDayNumber = Math.max(0, Math.min(rawDay, TOTAL_DAILY_THOUGHT_DAYS));

  let nextUnlockAt: string | null = null;
  const thoughts: DailyThought[] = DAILY_THOUGHT_QUOTES.map((item) => {
    const scheduledDate = addDaysToYMD(journeyStartDate, item.dayNumber - 1);
    const scheduledAtDate = getScheduledAtIST9AM(scheduledDate);
    const isPublished = referenceDate.getTime() >= scheduledAtDate.getTime();

    if (!isPublished && !nextUnlockAt) {
      nextUnlockAt = scheduledAtDate.toISOString();
    }

    const dto: DailyThought = {
      id: `local_day_${item.dayNumber}`,
      dayNumber: item.dayNumber,
      scheduledDate,
      formattedDate: formatYMDLong(scheduledDate),
      scheduledAt: scheduledAtDate.toISOString(),
      isPublished,
      publishedAt: isPublished ? scheduledAtDate.toISOString() : null,
      updatedAt: isPublished ? scheduledAtDate.toISOString() : null,
      isCustomized: false,
      isToday: scheduledDate === todayISTDate,
    };

    if (isPublished) {
      if (item.title) dto.title = item.title;
      dto.quote = item.quote;
    }

    return dto;
  });

  const unlockedCount = thoughts.filter((t) => t.isPublished).length;

  let todayThought: DailyThought | null = null;
  if (rawDay >= 1 && rawDay <= TOTAL_DAILY_THOUGHT_DAYS) {
    todayThought = thoughts.find((t) => t.scheduledDate === todayISTDate && t.isPublished) || null;
  } else if (rawDay > TOTAL_DAILY_THOUGHT_DAYS) {
    const published = thoughts.filter((t) => t.isPublished);
    todayThought = published.length > 0 ? published[published.length - 1] : null;
  }

  return {
    journeyStartDate,
    totalDays: TOTAL_DAILY_THOUGHT_DAYS,
    todayISTDate,
    currentDayNumber,
    unlockedCount,
    isWaitingForMorningUnlock:
      rawDay >= 1 && rawDay <= TOTAL_DAILY_THOUGHT_DAYS && todayThought === null,
    nextUnlockAt,
    thought: todayThought,
    thoughts,
  };
}

const INFORMAL_ADDRESSING_PATTERN =
  /\b(tum|tumhe|tumhari|tumhara|tumse|tumhare|tu|tujhe|tera|teri|tere)\b/gi;

export function findInformalAddressingViolations(text: string): string[] {
  if (!text) return [];
  const matches = text.match(INFORMAL_ADDRESSING_PATTERN);
  return matches ? Array.from(new Set(matches.map((m) => m.toLowerCase()))) : [];
}
