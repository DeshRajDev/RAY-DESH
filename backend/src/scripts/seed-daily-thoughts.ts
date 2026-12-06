/// <reference path="../../../declarations.d.ts" />
/// <reference path="../../declarations.d.ts" />
import { connectDatabase, disconnectDatabase } from '../config/database';
import { dailyThoughtsService } from '../modules/daily-thoughts/daily-thoughts.service';
import { logger } from '../utils/logger';

async function runIdempotentSeed() {
  try {
    await connectDatabase();
    logger.info('☁️ Running idempotent seed for "70 Days of Us" daily thoughts...');

    const seedResult = await dailyThoughtsService.seedDailyThoughtsForAllCouples();
    const publishResult = await dailyThoughtsService.publishDueDailyThoughts({
      sendNotifications: false,
    });

    logger.info(
      {
        couplesProcessed: seedResult.couplesProcessed,
        upsertedTotal: seedResult.upsertedTotal,
        modifiedTotal: seedResult.modifiedTotal,
        publishedCount: publishResult.publishedCount,
      },
      '✅ Idempotent Daily Thoughts seed completed without overwriting existing user data.'
    );

    await disconnectDatabase();
    process.exit(0);
  } catch (err) {
    logger.error({ err }, '❌ Failed to seed Daily Thoughts');
    await disconnectDatabase();
    process.exit(1);
  }
}

runIdempotentSeed();
