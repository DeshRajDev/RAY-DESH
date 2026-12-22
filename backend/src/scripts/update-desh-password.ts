import mongoose from 'mongoose';
import { env } from '../config/env';
import { User } from '../models/User';
import { hashPassword, verifyPassword } from '../utils/password';

async function run() {
  const newPassword = 'Love150504D';
  const passwordHash = await hashPassword(newPassword);

  const isValidHash = await verifyPassword(newPassword, passwordHash);
  if (!isValidHash) {
    throw new Error('Generated password hash failed verification.');
  }

  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    const res = await User.updateOne(
      { role: 'partner1' },
      { $set: { passwordHash } }
    );

    console.log('✅ Desh (partner1) password updated (passwordHash only):');
    console.log(
      JSON.stringify(
        {
          matchedCount: res.matchedCount,
          modifiedCount: res.modifiedCount,
        },
        null,
        2
      )
    );
  } finally {
    await mongoose.disconnect();
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Password update failed:', err?.message || err);
    process.exit(1);
  });
