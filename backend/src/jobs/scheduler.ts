/// <reference path="../../../declarations.d.ts" />
/// <reference path="../../declarations.d.ts" />
import cron from 'node-cron';
import { Story } from '../models/Story';
import { DateEvent } from '../models/DateEvent';
import { Notification } from '../models/Notification';
import { Couple } from '../models/Couple';
import { logger } from '../utils/logger';
import { daysUntil } from '../utils/date-calculator';
import { dailyThoughtsService } from '../modules/daily-thoughts/daily-thoughts.service';
import { wishesService } from '../modules/wishes/wishes.service';
import { getISTWallClock } from '../modules/daily-thoughts/daily-thoughts.utils';

export function startScheduledJobs(): void {
  // 1. Story Expiration Cleanup (Every hour)
  cron.schedule('0 * * * *', async () => {
    try {
      const now = new Date();
      const result = await Story.updateMany(
        { expiresAt: { $lte: now }, isArchived: false },
        { isArchived: true }
      );
      if (result.modifiedCount > 0) {
        logger.info(`🧹 Archived ${result.modifiedCount} expired stories.`);
      }
    } catch (err) {
      logger.error({ err }, 'Error during story expiration cleanup job');
    }
  });

  // 2. Birthday & Anniversary Reminders (Daily at 9:00 AM)
  cron.schedule('0 9 * * *', async () => {
    try {
      const couples = await Couple.find();

      for (const couple of couples) {
        const events = await DateEvent.find({ coupleId: couple._id });

        for (const event of events) {
          const daysLeft = daysUntil(event.date, event.isRecurringYearly);

          if (event.remindDaysBefore?.includes(daysLeft)) {
            // Deduplicate: check if notification already sent today for this event
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);

            const existing = await Notification.findOne({
              coupleId: couple._id,
              title: { $regex: event.title },
              createdAt: { $gte: todayStart },
            });

            if (!existing) {
              await Notification.create({
                coupleId: couple._id,
                recipientId: couple.partner1,
                type: 'date_soon',
                title: `${event.title} is in ${daysLeft} day${daysLeft === 1 ? '' : 's'}!`,
                description: event.description || 'Check your shared calendar for details.',
                isRead: false,
                linkUrl: '/dates',
                actionText: 'View Date',
              });

              await Notification.create({
                coupleId: couple._id,
                recipientId: couple.partner2,
                type: 'date_soon',
                title: `${event.title} is in ${daysLeft} day${daysLeft === 1 ? '' : 's'}!`,
                description: event.description || 'Check your shared calendar for details.',
                isRead: false,
                linkUrl: '/dates',
                actionText: 'View Date',
              });
            }
          }
        }
      }
    } catch (err) {
      logger.error({ err }, 'Error during date reminder job');
    }
  });

  // 3. Daily Love Thoughts Publishing (Every day at 9:00 AM Asia/Kolkata)
  const runDailyThoughtsPublish = async (sourceLabel: string) => {
    try {
      await dailyThoughtsService.seedDailyThoughtsForAllCouples();
      const res = await dailyThoughtsService.publishDueDailyThoughts({
        sendNotifications: true,
      });
      if (res.publishedCount > 0) {
        logger.info(
          { source: sourceLabel, ...res },
          `☁️ Published ${res.publishedCount} daily thought(s) (${res.notificationsSent} notification batch(es)).`
        );
      }
    } catch (err) {
      logger.error({ err, source: sourceLabel }, 'Error during daily thoughts publishing job');
    }
  };

  cron.schedule(
    '0 9 * * *',
    () => {
      void runDailyThoughtsPublish('cron-9am-ist');
    },
    { timezone: 'Asia/Kolkata' }
  );

  // Startup recovery: ensures all 70 thoughts exist and any missed 9:00 AM IST unlock is caught up safely
  void runDailyThoughtsPublish('startup-recovery');

  // 4. Daily 11:11 AM & 11:11 PM IST Wishes (Asia/Kolkata)
  const runScheduledWish = async (scheduleType: 'morning' | 'night', sourceLabel: string) => {
    try {
      const nowIST = getISTWallClock(new Date());
      const res = await wishesService.ensureScheduledWishForAllCouples(
        nowIST.ymd,
        scheduleType,
        'scheduled-cron'
      );
      if (res.createdCount > 0) {
        logger.info(
          { source: sourceLabel, date: nowIST.ymd, scheduleType, ...res },
          `🧿 Created ${res.createdCount} scheduled ${scheduleType} wish(es) for ${nowIST.ymd}.`
        );
      }
    } catch (err) {
      logger.error({ err, source: sourceLabel, scheduleType }, 'Error during scheduled wish job');
    }
  };

  cron.schedule(
    '11 11 * * *',
    () => {
      void runScheduledWish('morning', 'cron-1111am-ist');
    },
    { timezone: 'Asia/Kolkata' }
  );

  cron.schedule(
    '11 23 * * *',
    () => {
      void runScheduledWish('night', 'cron-1111pm-ist');
    },
    { timezone: 'Asia/Kolkata' }
  );

  // Startup catch-up: ensures any missed 11:11 AM / 11:11 PM IST wish since 2026-12-13 is created idempotently
  void wishesService
    .catchUpMissedWishes(new Date())
    .then((res) => {
      if (res.createdCount > 0) {
        logger.info(
          { source: 'startup-recovery', ...res },
          `🧿 Caught up ${res.createdCount} missed 11:11 wish(es).`
        );
      }
    })
    .catch((err) => {
      logger.error({ err, source: 'startup-recovery' }, 'Error during wishes startup catch-up');
    });

  logger.info('⏰ Background cron schedulers initialized.');
}
