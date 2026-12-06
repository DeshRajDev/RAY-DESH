import { IST_OFFSET_MS } from '../../utils/ist-time';
import { TOTAL_DAILY_THOUGHT_DAYS } from './daily-thoughts.data';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ISTWallClock {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  ymd: string; // YYYY-MM-DD
}

/**
 * Extracts deterministic Asia/Kolkata (UTC+05:30) wall-clock fields from any Date,
 * independent of the host machine's local timezone.
 */
export function getISTWallClock(referenceDate: Date = new Date()): ISTWallClock {
  const shifted = new Date(referenceDate.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();

  const ymd = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, second, ymd };
}

/**
 * Parses a YYYY-MM-DD string into numeric components.
 */
export function parseYMD(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${ymd}"`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/**
 * Adds a signed number of calendar days to a YYYY-MM-DD date string using UTC calendar math.
 */
export function addDaysToYMD(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYMD(ymd);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const dd = d.getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/**
 * Returns whole calendar day difference (targetYMD - startYMD).
 */
export function diffDaysBetweenYMD(targetYMD: string, startYMD: string): number {
  const a = parseYMD(targetYMD);
  const b = parseYMD(startYMD);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcA - utcB) / MS_PER_DAY);
}

/**
 * Returns the scheduled YYYY-MM-DD in IST for a given 1-based dayNumber.
 */
export function getScheduledDateForDay(dayNumber: number, journeyStartDate: string): string {
  return addDaysToYMD(journeyStartDate, dayNumber - 1);
}

/**
 * Returns the exact UTC Date representing 09:00:00 AM Asia/Kolkata on the given YYYY-MM-DD.
 */
export function getScheduledAtIST9AM(scheduledDateYMD: string): Date {
  return new Date(`${scheduledDateYMD}T09:00:00+05:30`);
}

/**
 * Calculates the 1-based journey day number for an IST YYYY-MM-DD calendar date.
 * Returns <= 0 if before journeyStartDate.
 */
export function getJourneyDayNumber(
  istYMD: string,
  journeyStartDate: string
): number {
  return diffDaysBetweenYMD(istYMD, journeyStartDate) + 1;
}

/**
 * Formats a YYYY-MM-DD date as e.g. "6 December 2026".
 */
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
 * Computes the next 9:00 AM IST unlock instant strictly after `referenceDate`
 * if there are still unpublished future days within the 70-day collection.
 */
export function getNextUnlockAt(
  journeyStartDate: string,
  referenceDate: Date = new Date(),
  totalDays: number = TOTAL_DAILY_THOUGHT_DAYS
): Date | null {
  for (let day = 1; day <= totalDays; day++) {
    const scheduledDate = getScheduledDateForDay(day, journeyStartDate);
    const scheduledAt = getScheduledAtIST9AM(scheduledDate);
    if (scheduledAt.getTime() > referenceDate.getTime()) {
      return scheduledAt;
    }
  }
  return null;
}

const INFORMAL_ADDRESSING_PATTERN =
  /\b(tum|tumhe|tumhari|tumhara|tumse|tumhare|tu|tujhe|tera|teri|tere)\b/gi;

/**
 * Audits a title or quote for informal addressing words using strict word boundaries.
 * Returns any matched informal tokens (empty array means fully respectful).
 */
export function findInformalAddressingViolations(text: string): string[] {
  if (!text) return [];
  const matches = text.match(INFORMAL_ADDRESSING_PATTERN);
  return matches ? Array.from(new Set(matches.map((m) => m.toLowerCase()))) : [];
}

