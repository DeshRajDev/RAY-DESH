import mongoose from 'mongoose';
import { env } from '../config/env';
import { wishesService } from '../modules/wishes/wishes.service';

async function run() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    const result = await wishesService.seedHistoricalWishes();
    console.log('✅ Wishes seeded successfully (wishes collection only):');
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Wishes seed failed:', err?.message || err);
    process.exit(1);
  });
