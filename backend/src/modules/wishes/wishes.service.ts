import { Types } from 'mongoose';
import { Couple } from '../../models/Couple';
import { Message } from '../../models/Message';
import { Notification } from '../../models/Notification';
import { Wish, WishScheduleType, WishSource } from '../../models/Wish';
import { sendPushToUser } from '../../services/push.service';
import { redisService } from '../../services/redis.service';
import { getSocketIo } from '../../sockets';
import { logger } from '../../utils/logger';
import { addDaysToYMD, getISTWallClock } from '../daily-thoughts/daily-thoughts.utils';
import {
  WISH_CHAT_START_DATE,
  WISH_DEC_SEED_END,
  WISH_DEC_SERIES_START,
  WISH_IMAGE_URL,
  WISH_MESSAGE_1,
  WISH_MESSAGE_2,
  WISH_MESSAGE_3,
  WISH_OCT_DEC_END,
  WISH_OCT_DEC_START,
} from './wishes.data';

export function getScheduledAtIST(ymd: string, scheduleType: WishScheduleType): Date {
  const timePart = scheduleType === 'morning' ? '11:11:00' : '23:11:00';
  return new Date(`${ymd}T${timePart}+05:30`);
}

export function getScheduledTimeLabel(scheduleType: WishScheduleType): '11:11 AM' | '11:11 PM' {
  return scheduleType === 'morning' ? '11:11 AM' : '11:11 PM';
}

export function buildWishIdempotencyKey(
  ymd: string,
  scheduleType: WishScheduleType,
  sequenceOrder = 1
): string {
  return `${ymd}-${scheduleType}-${sequenceOrder}`;
}

export interface ListWishesOptions {
  scheduleType?: 'all' | WishScheduleType;
  date?: string;
  page?: number;
  limit?: number;
}

class WishesService {
  async invalidateCoupleCache(couple: { partner1: Types.ObjectId; partner2: Types.ObjectId }): Promise<void> {
    await redisService.delMany([
      redisService.userKey(couple.partner1.toString(), 'wishes', 'summary'),
      redisService.userKey(couple.partner2.toString(), 'wishes', 'summary'),
    ]);
  }

  /**
   * Ensures a specific scheduled wish slot exists for all couples, attributed to Desh (partner1).
   * Idempotent via unique (coupleId, idempotencyKey) and $setOnInsert.
   */
  async ensureScheduledWishForAllCouples(
    ymd: string,
    scheduleType: WishScheduleType,
    source: WishSource = 'scheduled-cron'
  ): Promise<{ createdCount: number; skippedCount: number }> {
    const couples = await Couple.find().select('_id partner1 partner2').lean();
    if (couples.length === 0) {
      return { createdCount: 0, skippedCount: 0 };
    }

    const scheduledAt = getScheduledAtIST(ymd, scheduleType);
    const scheduledTime = getScheduledTimeLabel(scheduleType);
    const idempotencyKey = buildWishIdempotencyKey(ymd, scheduleType, 1);

    let createdCount = 0;
    let skippedCount = 0;

    for (const couple of couples) {
      const res = await Wish.updateOne(
        { coupleId: couple._id, idempotencyKey },
        {
          $setOnInsert: {
            coupleId: couple._id,
            senderId: couple.partner1,
            senderRole: 'partner1',
            date: ymd,
            scheduleType,
            scheduledTime,
            scheduledAt,
            sequenceOrder: 1,
            content: WISH_MESSAGE_1,
            imageUrl: WISH_IMAGE_URL,
            idempotencyKey,
            source,
          },
        },
        { upsert: true }
      );

      if ((res.upsertedCount || 0) > 0) {
        createdCount++;
        await this.invalidateCoupleCache(couple);
      } else {
        skippedCount++;
      }

      if (ymd >= WISH_CHAT_START_DATE) {
        await this.ensureScheduledChatMessageForCouple(couple, ymd, scheduleType, scheduledAt);
      }
    }

    return { createdCount, skippedCount };
  }

  /**
   * Inserts the scheduled 11:11 AM / 11:11 PM IST wish into the `messages` collection
   * from Desh (partner1) to Ray (partner2) starting from 2026-12-16 onward,
   * and notifies Ray via in-app Notification, Socket.IO, and Web Push.
   */
  async ensureScheduledChatMessageForCouple(
    couple: { _id: Types.ObjectId; partner1: Types.ObjectId; partner2: Types.ObjectId },
    ymd: string,
    scheduleType: WishScheduleType,
    scheduledAt: Date
  ): Promise<boolean> {
    if (ymd < WISH_CHAT_START_DATE) return false;

    const chatIdempotencyKey = `wish-chat-${ymd}-${scheduleType}`;
    const existing = await Message.findOne({
      coupleId: couple._id,
      idempotencyKey: chatIdempotencyKey,
    })
      .select('_id')
      .lean();

    if (existing) return false;

    const created = new Message({
      coupleId: couple._id,
      senderId: couple.partner1,
      receiverId: couple.partner2,
      senderRole: 'partner1',
      content: WISH_MESSAGE_1,
      type: 'text',
      attachments: [],
      reactions: [],
      isPinned: false,
      isFavorite: false,
      isRead: false,
      isDelivered: false,
      status: 'sent',
      isEdited: false,
      idempotencyKey: chatIdempotencyKey,
      createdAt: scheduledAt,
      updatedAt: scheduledAt,
    });
    await created.save({ timestamps: false });

    await redisService.delMany([
      redisService.userKey(couple.partner1.toString(), 'chat', 'latest'),
      redisService.userKey(couple.partner2.toString(), 'chat', 'latest'),
    ]);

    const serialized = created.toJSON();
    const io = getSocketIo();
    if (io) {
      io.to(`couple:${couple._id.toString()}`).emit('chat:message', serialized);
    }

    const preview =
      WISH_MESSAGE_1.length > 110 ? `${WISH_MESSAGE_1.slice(0, 107)}...` : WISH_MESSAGE_1;
    const notifTitle = `Desh · ${getScheduledTimeLabel(scheduleType)} Wish 🧿`;

    try {
      await Notification.create({
        coupleId: couple._id,
        recipientId: couple.partner2,
        type: 'wish_message',
        title: notifTitle,
        description: preview,
        isRead: false,
        linkUrl: '/chat',
        actionText: 'Open Chat',
      });

      await sendPushToUser(couple.partner2.toString(), {
        title: notifTitle,
        body: preview,
        url: '/chat',
        data: {
          type: 'wish_message',
          scheduleType,
          date: ymd,
          messageId: serialized.id,
        },
      });
    } catch (err) {
      logger.error({ err, ymd, scheduleType }, 'Failed to send 11:11 chat wish notification to Ray');
    }

    return true;
  }

  /**
   * Catches up any due 11:11 AM / 11:11 PM IST wishes from 2026-12-13 up to `referenceDate`
   * without duplicating existing records or pre-creating future slots.
   */
  async catchUpMissedWishes(referenceDate: Date = new Date()): Promise<{ createdCount: number }> {
    const nowIST = getISTWallClock(referenceDate);
    if (nowIST.ymd < WISH_DEC_SERIES_START) {
      return { createdCount: 0 };
    }

    let createdCount = 0;
    let cursor = WISH_DEC_SERIES_START;

    while (cursor <= nowIST.ymd) {
      for (const scheduleType of ['morning', 'night'] as const) {
        const scheduledAt = getScheduledAtIST(cursor, scheduleType);
        if (scheduledAt.getTime() <= referenceDate.getTime()) {
          const source: WishSource =
            cursor <= WISH_DEC_SEED_END ? 'historical-dec-13-16' : 'scheduled-cron';
          const res = await this.ensureScheduledWishForAllCouples(cursor, scheduleType, source);
          createdCount += res.createdCount;
        }
      }
      cursor = addDaysToYMD(cursor, 1);
    }

    return { createdCount };
  }

  /**
   * Narrowly scoped, idempotent seed for ONLY the `wishes` collection:
   * - 2026-10-10 through 2026-12-12: Message 2 (seq 1) + Message 3 (seq 2) for morning & night
   * - 2026-12-13 through 2026-12-16: Message 1 (seq 1) for morning & night
   */
  async seedHistoricalWishes(): Promise<{
    couplesProcessed: number;
    octDecPrepared: number;
    dec1316Prepared: number;
    insertedCount: number;
    matchedExistingCount: number;
  }> {
    const couples = await Couple.find().select('_id partner1 partner2').lean();
    if (couples.length === 0) {
      throw new Error('No couple found in database.');
    }

    const ops: any[] = [];
    let octDecPrepared = 0;
    let dec1316Prepared = 0;

    for (const couple of couples) {
      // Series B: 2026-10-10 through 2026-12-12 inclusive (Message 2 + Message 3)
      let cursor = WISH_OCT_DEC_START;
      while (cursor <= WISH_OCT_DEC_END) {
        for (const scheduleType of ['morning', 'night'] as const) {
          const scheduledAt = getScheduledAtIST(cursor, scheduleType);
          const scheduledTime = getScheduledTimeLabel(scheduleType);

          const messages = [
            { sequenceOrder: 1, content: WISH_MESSAGE_2 },
            { sequenceOrder: 2, content: WISH_MESSAGE_3 },
          ];

          for (const msg of messages) {
            const idempotencyKey = buildWishIdempotencyKey(cursor, scheduleType, msg.sequenceOrder);
            octDecPrepared++;
            ops.push({
              updateOne: {
                filter: { coupleId: couple._id, idempotencyKey },
                update: {
                  $setOnInsert: {
                    coupleId: couple._id,
                    senderId: couple.partner1,
                    senderRole: 'partner1',
                    date: cursor,
                    scheduleType,
                    scheduledTime,
                    scheduledAt,
                    sequenceOrder: msg.sequenceOrder,
                    content: msg.content,
                    imageUrl: WISH_IMAGE_URL,
                    idempotencyKey,
                    source: 'historical-oct-dec',
                  },
                },
                upsert: true,
              },
            });
          }
        }
        cursor = addDaysToYMD(cursor, 1);
      }

      // Series A: 2026-12-13 through 2026-12-16 inclusive (Message 1)
      let decCursor = WISH_DEC_SERIES_START;
      while (decCursor <= WISH_DEC_SEED_END) {
        for (const scheduleType of ['morning', 'night'] as const) {
          const scheduledAt = getScheduledAtIST(decCursor, scheduleType);
          const scheduledTime = getScheduledTimeLabel(scheduleType);
          const idempotencyKey = buildWishIdempotencyKey(decCursor, scheduleType, 1);
          dec1316Prepared++;
          ops.push({
            updateOne: {
              filter: { coupleId: couple._id, idempotencyKey },
              update: {
                $setOnInsert: {
                  coupleId: couple._id,
                  senderId: couple.partner1,
                  senderRole: 'partner1',
                  date: decCursor,
                  scheduleType,
                  scheduledTime,
                  scheduledAt,
                  sequenceOrder: 1,
                  content: WISH_MESSAGE_1,
                  imageUrl: WISH_IMAGE_URL,
                  idempotencyKey,
                  source: 'historical-dec-13-16',
                },
              },
              upsert: true,
            },
          });
        }
        decCursor = addDaysToYMD(decCursor, 1);
      }
    }

    let insertedCount = 0;
    let matchedExistingCount = 0;
    const BATCH_SIZE = 500;

    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
      const batch = ops.slice(i, i + BATCH_SIZE);
      const res = await Wish.bulkWrite(batch, { ordered: false });
      insertedCount += res.upsertedCount || 0;
      matchedExistingCount += res.matchedCount || 0;
    }

    for (const couple of couples) {
      await this.invalidateCoupleCache(couple);
    }

    return {
      couplesProcessed: couples.length,
      octDecPrepared,
      dec1316Prepared,
      insertedCount,
      matchedExistingCount,
    };
  }

  async listWishesForCouple(coupleId: string, options: ListWishesOptions = {}) {
    const scheduleType = options.scheduleType || 'all';
    const date = options.date;
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(50, Math.max(1, options.limit || 20));
    const skip = (page - 1) * limit;

    const baseFilter: Record<string, any> = {
      coupleId: new Types.ObjectId(coupleId),
    };
    if (date) {
      baseFilter.date = date;
    }

    const filter: Record<string, any> = { ...baseFilter };
    if (scheduleType === 'morning' || scheduleType === 'night') {
      filter.scheduleType = scheduleType;
    }

    const [wishes, total, morningCount, nightCount] = await Promise.all([
      Wish.find(filter)
        .populate('senderId', 'name avatar role')
        .sort({ scheduledAt: -1, sequenceOrder: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Wish.countDocuments(filter),
      Wish.countDocuments({ ...baseFilter, scheduleType: 'morning' }),
      Wish.countDocuments({ ...baseFilter, scheduleType: 'night' }),
    ]);

    const normalized = wishes.map((w: any) => ({
      id: w._id.toString(),
      coupleId: w.coupleId.toString(),
      senderId: w.senderId?._id ? w.senderId._id.toString() : w.senderId?.toString(),
      sender: w.senderId?._id
        ? {
            id: w.senderId._id.toString(),
            name: w.senderId.name,
            avatar: w.senderId.avatar,
            role: w.senderId.role,
          }
        : undefined,
      senderRole: w.senderRole,
      date: w.date,
      scheduleType: w.scheduleType,
      scheduledTime: w.scheduledTime,
      scheduledAt: w.scheduledAt,
      sequenceOrder: w.sequenceOrder,
      content: w.content,
      imageUrl: w.imageUrl,
      idempotencyKey: w.idempotencyKey,
      source: w.source,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    }));

    return {
      wishes: normalized,
      total,
      morningCount,
      nightCount,
      page,
      limit,
      hasMore: skip + normalized.length < total,
    };
  }
}

export const wishesService = new WishesService();
