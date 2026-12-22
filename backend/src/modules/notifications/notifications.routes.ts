import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { requireCouple, requireDeshAdmin } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { AuthenticatedRequest } from '../../types';
import { Notification } from '../../models/Notification';
import { Couple } from '../../models/Couple';
import {
  getPushSubscriptionStats,
  isPushConfigured,
  sendPushBroadcast,
} from '../../services/push.service';
import { getSocketIo } from '../../sockets';
import { sendSuccess, sendError } from '../../utils/response';

const router = Router();

// GET notifications for recipient
router.get('/', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const notifications = await Notification.find({
      coupleId: req.couple!.id,
      recipientId: req.user!.id,
    }).sort({ createdAt: -1 });

    return sendSuccess(res, notifications.map((n: any) => n.toJSON()));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch notifications';
    return sendError(res, msg, 500);
  }
});

// POST mark single notification as read
router.post('/:id/read', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipientId: req.user!.id },
      { isRead: true },
      { new: true }
    );
    if (!notif) return sendError(res, 'Notification not found', 404);
    return sendSuccess(res, notif.toJSON());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to mark notification read';
    return sendError(res, msg, 500);
  }
});

// POST mark all as read
router.post('/mark-all-read', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await Notification.updateMany(
      { coupleId: req.couple!.id, recipientId: req.user!.id, isRead: false },
      { isRead: true }
    );
    return sendSuccess(res, { marked: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to mark notifications read';
    return sendError(res, msg, 500);
  }
});

// GET VAPID public key
router.get('/vapid-public-key', (_req: any, res: Response) => {
  const { env } = require('../../config/env');
  const { normalizeVapidKey } = require('../../services/push.service');
  const publicKey = normalizeVapidKey(env.VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY);
  if (!publicKey) {
    return sendError(
      res,
      'Web Push VAPID public key is not configured on this server. Please set VAPID_PUBLIC_KEY in your environment.',
      503
    );
  }
  return sendSuccess(res, { publicKey });
});

// POST save push subscription
router.post('/push-subscription', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { endpoint, keys } = req.body;
    if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
      return sendError(res, 'Invalid subscription payload', 400);
    }

    const { PushSubscription } = require('../../models/PushSubscription');
    const sub = await PushSubscription.findOneAndUpdate(
      { userId: req.user!.id, endpoint },
      {
        userId: req.user!.id,
        coupleId: req.couple!.id,
        endpoint,
        keys,
        userAgent: req.headers['user-agent'] || '',
      },
      { upsert: true, new: true }
    );

    return sendSuccess(res, { subscribed: true, id: sub._id });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save push subscription';
    return sendError(res, msg, 500);
  }
});

// DELETE remove push subscription
router.delete('/push-subscription', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { endpoint } = req.body;
    const { PushSubscription } = require('../../models/PushSubscription');
    await PushSubscription.deleteMany({ userId: req.user!.id, ...(endpoint ? { endpoint } : {}) });
    return sendSuccess(res, { unsubscribed: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to remove push subscription';
    return sendError(res, msg, 500);
  }
});

// POST send test push notification to current user's subscribed devices
router.post('/test-push', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sendPushToUser, isPushConfigured } = require('../../services/push.service');
    const configured = isPushConfigured();
    if (!configured) {
      return sendError(res, 'Web Push VAPID keys are not configured on the server.', 503);
    }

    const result = await sendPushToUser(req.user!.id, {
      title: req.user?.name || 'Ray',
      body: 'Test notification & app badge check ❤️',
      url: '/chat',
      data: { type: 'test', unreadCount: 1 },
    });

    return sendSuccess(res, { ...result, configured });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to send test push';
    return sendError(res, msg, 500);
  }
});

// GET /api/v1/notifications/broadcast/stats — Desh-only active subscriber count
router.get(
  '/broadcast/stats',
  authenticate,
  requireCouple,
  requireDeshAdmin,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const stats = await getPushSubscriptionStats();
      return sendSuccess(res, {
        ...stats,
        pushConfigured: isPushConfigured(),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load push stats';
      return sendError(res, msg, 500);
    }
  }
);

const broadcastSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Title is required').max(120),
    body: z.string().trim().min(1, 'Content is required').max(1000),
    imageUrl: z.string().trim().optional(),
    url: z.string().trim().optional(),
    subscriptionIds: z.array(z.string().trim()).optional(),
  }),
});

// POST /api/v1/notifications/broadcast — Desh-only manual push + in-app notification to selected/all installed/enabled Ray users
router.post(
  '/broadcast',
  authenticate,
  requireCouple,
  requireDeshAdmin,
  validate(broadcastSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, body, imageUrl, url, subscriptionIds } = req.body as {
        title: string;
        body: string;
        imageUrl?: string;
        url?: string;
        subscriptionIds?: string[];
      };

      if (!isPushConfigured()) {
        return sendError(res, 'Web Push VAPID keys are not configured on this server.', 503);
      }

      const targetUrl = url && url.startsWith('/') ? url : '/dashboard';
      const cleanImage = imageUrl && imageUrl.length > 0 ? imageUrl : undefined;

      const pushResult = await sendPushBroadcast(
        {
          title,
          body,
          image: cleanImage,
          url: targetUrl,
          tag: `ray-broadcast-${Date.now()}`,
          data: {
            type: 'broadcast',
            imageUrl: cleanImage,
            sentBy: req.user!.id,
          },
        },
        undefined,
        subscriptionIds
      );

      let inAppCreated = 0;
      const couple = await Couple.findById(req.couple!.id).select('partner1 partner2').lean();
      if (couple) {
        const recipients = Array.from(
          new Set([couple.partner1?.toString(), couple.partner2?.toString()].filter(Boolean) as string[])
        );
        const io = getSocketIo();

        for (const recipientId of recipients) {
          const notif = await Notification.create({
            coupleId: couple._id,
            recipientId,
            type: 'wish_message',
            title,
            description: body,
            avatar: cleanImage,
            isRead: false,
            linkUrl: targetUrl,
            actionText: 'View',
          });
          inAppCreated++;

          if (io) {
            io.to(`couple:${couple._id.toString()}`).emit('notification:new', notif.toJSON());
          }
        }
      }

      return sendSuccess(res, {
        subscribersTargeted: pushResult.targeted,
        pushSent: pushResult.sent,
        pushFailed: pushResult.failed,
        errors: pushResult.errors,
        inAppCreated,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to broadcast notification';
      return sendError(res, msg, 500);
    }
  }
);

// PATCH /api/v1/notifications/broadcast/subscriptions/:id — Desh-only rename a subscribed device
router.patch(
  '/broadcast/subscriptions/:id',
  authenticate,
  requireCouple,
  requireDeshAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const deviceName = typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim().slice(0, 80) : '';
      const { PushSubscription } = require('../../models/PushSubscription');
      const updated = await PushSubscription.findByIdAndUpdate(
        req.params.id,
        { deviceName },
        { new: true }
      );
      if (!updated) {
        return sendError(res, 'Subscription device not found', 404);
      }
      return sendSuccess(res, { id: req.params.id, deviceName: updated.deviceName || '' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to rename device subscription';
      return sendError(res, msg, 500);
    }
  }
);

// DELETE /api/v1/notifications/broadcast/subscriptions/:id — Desh-only remove a subscribed device
router.delete(
  '/broadcast/subscriptions/:id',
  authenticate,
  requireCouple,
  requireDeshAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { PushSubscription } = require('../../models/PushSubscription');
      const deleted = await PushSubscription.findByIdAndDelete(req.params.id);
      if (!deleted) {
        return sendError(res, 'Subscription device not found', 404);
      }
      return sendSuccess(res, { deleted: true, id: req.params.id });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to remove device subscription';
      return sendError(res, msg, 500);
    }
  }
);

export const notificationRoutes = router;
