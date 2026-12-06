import mongoose from 'mongoose';
import { Couple } from '../../models/Couple';
import { DailyThought, IDailyThought } from '../../models/DailyThought';
import { Notification } from '../../models/Notification';
import { sendPushToUser } from '../../services/push.service';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';
import { DAILY_THOUGHT_QUOTES, TOTAL_DAILY_THOUGHT_DAYS } from './daily-thoughts.data';
import {
  findInformalAddressingViolations,
  formatYMDLong,
  getISTWallClock,
  getJourneyDayNumber,
  getNextUnlockAt,
  getScheduledAtIST9AM,
  getScheduledDateForDay,
} from './daily-thoughts.utils';

export interface DailyThoughtDTO {
  id: string;
  dayNumber: number;
  title?: string;
  quote?: string;
  scheduledDate: string;
  formattedDate: string;
  scheduledAt: string;
  isPublished: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
  isCustomized: boolean;
  isToday: boolean;
}

export interface TodayDailyThoughtResponse {
  journeyStartDate: string;
  totalDays: number;
  todayISTDate: string;
  currentDayNumber: number;
  unlockedCount: number;
  isWaitingForMorningUnlock: boolean;
  nextUnlockAt: string | null;
  thought: DailyThoughtDTO | null;
}

export interface AllDailyThoughtsResponse {
  journeyStartDate: string;
  totalDays: number;
  todayISTDate: string;
  currentDayNumber: number;
  unlockedCount: number;
  nextUnlockAt: string | null;
  thoughts: DailyThoughtDTO[];
}

export interface PublishOptions {
  sendNotifications?: boolean;
  referenceDate?: Date;
  journeyStartDate?: string;
}

export interface SeedOptions {
  referenceDate?: Date;
  journeyStartDate?: string;
}

export interface AdminThoughtUpdateInput {
  title?: string;
  quote: string;
}

export interface AdminThoughtCreateInput {
  dayNumber: number;
  title?: string;
  quote: string;
}

export class DailyThoughtsService {
  private serializeThought(
    thought: IDailyThought,
    todayISTDate: string,
    referenceDate: Date
  ): DailyThoughtDTO {
    const canReveal =
      Boolean(thought.isPublished) &&
      thought.scheduledAt.getTime() <= referenceDate.getTime();

    const base: DailyThoughtDTO = {
      id: thought._id.toString(),
      dayNumber: thought.dayNumber,
      scheduledDate: thought.scheduledDate,
      formattedDate: formatYMDLong(thought.scheduledDate),
      scheduledAt: thought.scheduledAt.toISOString(),
      isPublished: canReveal,
      publishedAt: canReveal && thought.publishedAt ? thought.publishedAt.toISOString() : null,
      updatedAt: thought.updatedAt ? thought.updatedAt.toISOString() : null,
      isCustomized: Boolean(thought.isCustomized),
      isToday: thought.scheduledDate === todayISTDate,
    };

    if (canReveal) {
      if (thought.title) {
        base.title = thought.title;
      }
      base.quote = thought.quote;
    }

    return base;
  }

  private assertRespectfulLanguage(title?: string, quote?: string): void {
    const violations = Array.from(
      new Set([
        ...findInformalAddressingViolations(title || ''),
        ...findInformalAddressingViolations(quote || ''),
      ])
    );

    if (violations.length > 0) {
      throw new Error(
        `Please use respectful addressing (Aap/Aapko/Aapki/Aapka/Aapse/Aapke) instead of informal word(s): ${violations.join(', ')}`
      );
    }
  }

  /**
   * Idempotently seeds/syncs all 70 daily thoughts for a single couple.
   * Preserves createdAt, publishedAt, isPublished, scheduledDate, scheduledAt,
   * and any manual admin edits (isCustomized: true).
   */
  public async seedDailyThoughtsForCouple(
    coupleId: string | mongoose.Types.ObjectId,
    options: SeedOptions = {}
  ): Promise<{ upsertedCount: number; matchedCount: number; modifiedCount: number }> {
    const coupleObjId = new mongoose.Types.ObjectId(coupleId);
    const referenceDate = options.referenceDate ?? new Date();
    const journeyStartDate = options.journeyStartDate ?? env.DAILY_THOUGHTS_START_DATE;

    const existingDocs = await DailyThought.find({ coupleId: coupleObjId });
    const existingByDay = new Map<number, IDailyThought>();
    for (const doc of existingDocs) {
      existingByDay.set(doc.dayNumber, doc);
    }

    let upsertedCount = 0;
    let matchedCount = 0;
    let modifiedCount = 0;

    for (const entry of DAILY_THOUGHT_QUOTES) {
      const scheduledDate = getScheduledDateForDay(entry.dayNumber, journeyStartDate);
      const scheduledAt = getScheduledAtIST9AM(scheduledDate);
      const isDue = referenceDate.getTime() >= scheduledAt.getTime();
      const desiredTitle = (entry.title || '').trim();
      const desiredQuote = entry.quote.trim();

      const existing = existingByDay.get(entry.dayNumber);

      if (!existing) {
        await DailyThought.updateOne(
          { coupleId: coupleObjId, dayNumber: entry.dayNumber },
          {
            $setOnInsert: {
              coupleId: coupleObjId,
              dayNumber: entry.dayNumber,
              title: desiredTitle,
              quote: desiredQuote,
              scheduledDate,
              scheduledAt,
              isPublished: isDue,
              publishedAt: isDue ? scheduledAt : null,
              notificationSent: isDue,
              notificationSentAt: isDue ? scheduledAt : null,
              isCustomized: false,
              source: '70-days-of-us',
            },
          },
          { upsert: true }
        );
        upsertedCount += 1;
        continue;
      }

      matchedCount += 1;

      if (existing.isCustomized) {
        continue;
      }

      const existingTitle = (existing.title || '').trim();
      const existingQuote = (existing.quote || '').trim();
      const needsContentSync =
        existingTitle !== desiredTitle || existingQuote !== desiredQuote;

      if (needsContentSync) {
        // Preserve original createdAt, publishedAt, isPublished, scheduledDate, scheduledAt
        await DailyThought.updateOne(
          { _id: existing._id },
          {
            $set: {
              title: desiredTitle,
              quote: desiredQuote,
              updatedAt: new Date(),
            },
          }
        );
        modifiedCount += 1;
      }
    }

    return { upsertedCount, matchedCount, modifiedCount };
  }

  /**
   * Idempotently seeds/syncs all 70 thoughts across every couple in the database.
   */
  public async seedDailyThoughtsForAllCouples(options: SeedOptions = {}): Promise<{
    couplesProcessed: number;
    upsertedTotal: number;
    modifiedTotal: number;
  }> {
    const couples = await Couple.find({}, { _id: 1 });
    let upsertedTotal = 0;
    let modifiedTotal = 0;

    for (const couple of couples) {
      const res = await this.seedDailyThoughtsForCouple(couple._id, options);
      upsertedTotal += res.upsertedCount;
      modifiedTotal += res.modifiedCount;
    }

    return {
      couplesProcessed: couples.length,
      upsertedTotal,
      modifiedTotal,
    };
  }

  /**
   * Ensures a couple has all 70 thoughts present before reads.
   */
  public async ensureCoupleSeeded(
    coupleId: string | mongoose.Types.ObjectId,
    options: SeedOptions = {}
  ): Promise<void> {
    const count = await DailyThought.countDocuments({
      coupleId: new mongoose.Types.ObjectId(coupleId),
    });
    if (count < TOTAL_DAILY_THOUGHT_DAYS) {
      await this.seedDailyThoughtsForCouple(coupleId, options);
    }
  }

  /**
   * Atomically publishes any due thoughts (scheduledAt <= now) without duplicating
   * publications or replaying historical notifications for past days.
   */
  public async publishDueDailyThoughts(options: PublishOptions = {}): Promise<{
    publishedCount: number;
    notificationsSent: number;
  }> {
    const referenceDate = options.referenceDate ?? new Date();
    const sendNotifications = options.sendNotifications ?? true;
    const todayIST = getISTWallClock(referenceDate).ymd;

    const dueCandidates = await DailyThought.find({
      isPublished: false,
      scheduledAt: { $lte: referenceDate },
    }).sort({ dayNumber: 1 });

    let publishedCount = 0;
    let notificationsSent = 0;

    for (const candidate of dueCandidates) {
      const isHistoricalCatchup = candidate.scheduledDate < todayIST;
      const publishedAt = isHistoricalCatchup ? candidate.scheduledAt : referenceDate;

      const claimed = await DailyThought.findOneAndUpdate(
        {
          _id: candidate._id,
          isPublished: false,
          scheduledAt: { $lte: referenceDate },
        },
        {
          $set: {
            isPublished: true,
            publishedAt,
            ...(isHistoricalCatchup
              ? { notificationSent: true, notificationSentAt: candidate.scheduledAt }
              : {}),
          },
        },
        { new: true }
      );

      if (!claimed) {
        continue;
      }

      publishedCount += 1;

      if (!sendNotifications || isHistoricalCatchup || claimed.scheduledDate !== todayIST) {
        continue;
      }

      const notifClaim = await DailyThought.findOneAndUpdate(
        {
          _id: claimed._id,
          notificationSent: false,
        },
        {
          $set: {
            notificationSent: true,
            notificationSentAt: referenceDate,
          },
        },
        { new: true }
      );

      if (!notifClaim) {
        continue;
      }

      try {
        const couple = await Couple.findById(claimed.coupleId);
        if (!couple) continue;

        const recipientIds = Array.from(
          new Set(
            [couple.partner1?.toString(), couple.partner2?.toString()].filter(Boolean) as string[]
          )
        );

        const title = claimed.title
          ? `Day ${claimed.dayNumber} · ${claimed.title}`
          : `Day ${claimed.dayNumber} · A Little Thought for You ❤️`;
        const description = claimed.quote.length > 110
          ? `${claimed.quote.slice(0, 107)}...`
          : claimed.quote;

        for (const recipientId of recipientIds) {
          await Notification.create({
            coupleId: couple._id,
            recipientId: new mongoose.Types.ObjectId(recipientId),
            type: 'daily_thought',
            title,
            description,
            isRead: false,
            linkUrl: '/daily-thoughts',
            actionText: 'Read Thought',
          });

          await sendPushToUser(recipientId, {
            title,
            body: description,
            url: '/daily-thoughts',
            data: { dayNumber: claimed.dayNumber, type: 'daily_thought' },
          });
        }

        notificationsSent += 1;
      } catch (err) {
        logger.error({ err, thoughtId: claimed._id.toString() }, 'Failed to send daily thought notification');
      }
    }

    return { publishedCount, notificationsSent };
  }

  /**
   * Desh-only edit: updates title/quote and updatedAt while strictly preserving
   * original createdAt, publishedAt, scheduledDate, scheduledAt, and isPublished.
   */
  public async updateThoughtByDesh(
    coupleId: string,
    dayNumber: number,
    input: AdminThoughtUpdateInput,
    referenceDate: Date = new Date()
  ): Promise<DailyThoughtDTO> {
    const cleanTitle = (input.title || '').trim();
    const cleanQuote = (input.quote || '').trim();

    if (!cleanQuote) {
      throw new Error('Quote content is required.');
    }

    this.assertRespectfulLanguage(cleanTitle, cleanQuote);

    const coupleObjId = new mongoose.Types.ObjectId(coupleId);
    const existing = await DailyThought.findOne({ coupleId: coupleObjId, dayNumber });

    if (!existing) {
      throw new Error(`Daily thought for Day ${dayNumber} not found.`);
    }

    const updated = await DailyThought.findOneAndUpdate(
      { _id: existing._id, coupleId: coupleObjId },
      {
        $set: {
          title: cleanTitle,
          quote: cleanQuote,
          isCustomized: true,
        },
      },
      { new: true }
    );

    if (!updated) {
      throw new Error(`Failed to update Day ${dayNumber}.`);
    }

    const todayIST = getISTWallClock(referenceDate).ymd;
    return this.serializeThought(updated, todayIST, referenceDate);
  }

  /**
   * Desh-only creation: adds a new daily thought for a future day aligned to 9:00 AM IST.
   */
  public async createFutureThoughtByDesh(
    coupleId: string,
    input: AdminThoughtCreateInput,
    referenceDate: Date = new Date(),
    journeyStartDate: string = env.DAILY_THOUGHTS_START_DATE
  ): Promise<DailyThoughtDTO> {
    const cleanTitle = (input.title || '').trim();
    const cleanQuote = (input.quote || '').trim();

    if (!cleanQuote) {
      throw new Error('Quote content is required.');
    }

    this.assertRespectfulLanguage(cleanTitle, cleanQuote);

    const coupleObjId = new mongoose.Types.ObjectId(coupleId);
    const existing = await DailyThought.findOne({
      coupleId: coupleObjId,
      dayNumber: input.dayNumber,
    });

    if (existing) {
      const err = new Error(`Day ${input.dayNumber} already exists. Use edit instead.`);
      (err as any).statusCode = 409;
      throw err;
    }

    const scheduledDate = getScheduledDateForDay(input.dayNumber, journeyStartDate);
    const scheduledAt = getScheduledAtIST9AM(scheduledDate);

    if (scheduledAt.getTime() <= referenceDate.getTime()) {
      throw new Error(
        `Day ${input.dayNumber} (${scheduledDate} 9:00 AM IST) is in the past. Only future days can be added.`
      );
    }

    const created = await DailyThought.create({
      coupleId: coupleObjId,
      dayNumber: input.dayNumber,
      title: cleanTitle,
      quote: cleanQuote,
      scheduledDate,
      scheduledAt,
      isPublished: false,
      publishedAt: null,
      notificationSent: false,
      notificationSentAt: null,
      isCustomized: true,
      source: 'admin-created',
    });

    const todayIST = getISTWallClock(referenceDate).ymd;
    return this.serializeThought(created, todayIST, referenceDate);
  }

  /**
   * Returns today's published thought for the homepage card.
   */
  public async getTodayThoughtForCouple(
    coupleId: string,
    referenceDate: Date = new Date(),
    journeyStartDate: string = env.DAILY_THOUGHTS_START_DATE
  ): Promise<TodayDailyThoughtResponse> {
    await this.ensureCoupleSeeded(coupleId, { referenceDate, journeyStartDate });
    await this.publishDueDailyThoughts({
      sendNotifications: true,
      referenceDate,
      journeyStartDate,
    });

    const coupleObjId = new mongoose.Types.ObjectId(coupleId);
    const todayIST = getISTWallClock(referenceDate).ymd;
    const maxDoc = await DailyThought.findOne({ coupleId: coupleObjId })
      .sort({ dayNumber: -1 })
      .select('dayNumber');
    const totalDays = Math.max(TOTAL_DAILY_THOUGHT_DAYS, maxDoc?.dayNumber || TOTAL_DAILY_THOUGHT_DAYS);

    const rawDayNumber = getJourneyDayNumber(todayIST, journeyStartDate);
    const currentDayNumber = Math.max(0, Math.min(rawDayNumber, totalDays));

    const unlockedCount = await DailyThought.countDocuments({
      coupleId: coupleObjId,
      isPublished: true,
      scheduledAt: { $lte: referenceDate },
    });

    let thoughtDoc: IDailyThought | null = null;

    if (rawDayNumber >= 1 && rawDayNumber <= totalDays) {
      thoughtDoc = await DailyThought.findOne({
        coupleId: coupleObjId,
        scheduledDate: todayIST,
        isPublished: true,
        scheduledAt: { $lte: referenceDate },
      });
    } else if (rawDayNumber > totalDays) {
      thoughtDoc = await DailyThought.findOne({
        coupleId: coupleObjId,
        isPublished: true,
        scheduledAt: { $lte: referenceDate },
      }).sort({ dayNumber: -1 });
    }

    const isWaitingForMorningUnlock =
      rawDayNumber >= 1 &&
      rawDayNumber <= totalDays &&
      thoughtDoc === null;

    const nextUnlock = getNextUnlockAt(journeyStartDate, referenceDate, totalDays);

    return {
      journeyStartDate,
      totalDays,
      todayISTDate: todayIST,
      currentDayNumber,
      unlockedCount,
      isWaitingForMorningUnlock,
      nextUnlockAt: nextUnlock ? nextUnlock.toISOString() : null,
      thought: thoughtDoc ? this.serializeThought(thoughtDoc, todayIST, referenceDate) : null,
    };
  }

  /**
   * Returns all thoughts for the /daily-thoughts timeline page.
   * Unpublished/future thoughts NEVER include `title` or `quote`.
   */
  public async getAllThoughtsForCouple(
    coupleId: string,
    referenceDate: Date = new Date(),
    journeyStartDate: string = env.DAILY_THOUGHTS_START_DATE
  ): Promise<AllDailyThoughtsResponse> {
    await this.ensureCoupleSeeded(coupleId, { referenceDate, journeyStartDate });
    await this.publishDueDailyThoughts({
      sendNotifications: true,
      referenceDate,
      journeyStartDate,
    });

    const coupleObjId = new mongoose.Types.ObjectId(coupleId);
    const todayIST = getISTWallClock(referenceDate).ymd;

    const docs = await DailyThought.find({ coupleId: coupleObjId }).sort({ dayNumber: 1 });
    const thoughts: DailyThoughtDTO[] = docs.map((doc: IDailyThought) =>
      this.serializeThought(doc, todayIST, referenceDate)
    );
    const totalDays = Math.max(
      TOTAL_DAILY_THOUGHT_DAYS,
      thoughts.length > 0 ? thoughts[thoughts.length - 1].dayNumber : TOTAL_DAILY_THOUGHT_DAYS
    );
    const rawDayNumber = getJourneyDayNumber(todayIST, journeyStartDate);
    const currentDayNumber = Math.max(0, Math.min(rawDayNumber, totalDays));
    const unlockedCount = thoughts.filter((t: DailyThoughtDTO) => t.isPublished).length;
    const nextUnlock = getNextUnlockAt(journeyStartDate, referenceDate, totalDays);

    return {
      journeyStartDate,
      totalDays,
      todayISTDate: todayIST,
      currentDayNumber,
      unlockedCount,
      nextUnlockAt: nextUnlock ? nextUnlock.toISOString() : null,
      thoughts,
    };
  }
}

export const dailyThoughtsService = new DailyThoughtsService();
