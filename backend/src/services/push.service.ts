import webpush from 'web-push';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { PushSubscription } from '../models/PushSubscription';
import mongoose from 'mongoose';

let isVapidInitialized = false;

export function normalizeVapidKey(raw?: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function initVapid(): boolean {
  if (isVapidInitialized) return true;

  const publicKey = normalizeVapidKey(env.VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY);
  const privateKey = normalizeVapidKey(env.VAPID_PRIVATE_KEY || process.env.VAPID_PRIVATE_KEY);
  const subject = (env.VAPID_SUBJECT || process.env.VAPID_SUBJECT || 'mailto:contact@ray.app').trim();

  if (!publicKey || !privateKey) {
    logger.warn('⚠️ Web Push VAPID keys not configured in environment. Push notifications are disabled until VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set.');
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    isVapidInitialized = true;
    logger.info('✅ Web Push VAPID configuration initialized successfully.');
    return true;
  } catch (err: any) {
    logger.error('❌ Failed to initialize Web Push VAPID details: ' + (err?.message || 'Invalid keys'));
    return false;
  }
}

// Attempt validation at startup without crashing
initVapid();

export function isPushConfigured(): boolean {
  return initVapid();
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  image?: string;
  tag?: string;
  url?: string;
  data?: Record<string, unknown>;
}

export interface PushDeliveryError {
  id: string;
  statusCode?: number;
  message: string;
}

async function deliverToSubscriptions(
  subscriptions: any[],
  payload: PushNotificationPayload
): Promise<{ targeted: number; sent: number; failed: number; errors: PushDeliveryError[] }> {
  if (!initVapid() || !subscriptions || subscriptions.length === 0) {
    return { targeted: subscriptions?.length || 0, sent: 0, failed: 0, errors: [] };
  }

  const bodyObj: Record<string, unknown> = {
    title: payload.title || 'Ray',
    body: payload.body || 'You have a new update in your sanctuary.',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    url: payload.url || '/chat',
    data: payload.data || {},
  };

  if (payload.image) {
    bodyObj.image = payload.image;
  }
  if (payload.tag) {
    bodyObj.tag = payload.tag;
  }

  const stringifiedPayload = JSON.stringify(bodyObj);
  const requestOptions = {
    TTL: 86400,
    urgency: 'high' as const,
  };

  let sent = 0;
  let failed = 0;
  const errors: PushDeliveryError[] = [];

  await Promise.all(
    subscriptions.map(async (sub: any) => {
      const pushConfig = {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      };

      try {
        await webpush.sendNotification(pushConfig, stringifiedPayload, requestOptions);
        sent++;
      } catch (err: any) {
        failed++;
        const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : undefined;
        const message = err?.body || err?.message || 'Push delivery failed';
        errors.push({
          id: sub._id?.toString() || '',
          statusCode,
          message: String(message).slice(0, 160),
        });
        if (statusCode === 404 || statusCode === 410) {
          logger.info({ endpoint: sub.endpoint }, 'Push subscription expired, pruning from DB');
          await PushSubscription.deleteOne({ _id: sub._id });
        } else {
          logger.warn({ statusCode, err: message, endpoint: sub.endpoint }, 'Web push delivery failed');
        }
      }
    })
  );

  return { targeted: subscriptions.length, sent, failed, errors };
}

export async function sendPushToUser(
  userId: string | mongoose.Types.ObjectId,
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number }> {
  try {
    if (!initVapid()) {
      return { sent: 0, failed: 0 };
    }

    const subscriptions = await PushSubscription.find({ userId: new mongoose.Types.ObjectId(userId) });
    const res = await deliverToSubscriptions(subscriptions, payload);
    return { sent: res.sent, failed: res.failed };
  } catch (err) {
    logger.error({ err }, 'Error in sendPushToUser');
    return { sent: 0, failed: 0 };
  }
}

export async function sendPushBroadcast(
  payload: PushNotificationPayload,
  coupleId?: string | mongoose.Types.ObjectId,
  subscriptionIds?: string[]
): Promise<{ targeted: number; sent: number; failed: number; errors: PushDeliveryError[] }> {
  try {
    if (!initVapid()) {
      return { targeted: 0, sent: 0, failed: 0, errors: [{ id: '', message: 'VAPID keys not configured' }] };
    }

    const filter: Record<string, any> = coupleId
      ? { coupleId: new mongoose.Types.ObjectId(coupleId) }
      : {};
    if (Array.isArray(subscriptionIds) && subscriptionIds.length > 0) {
      filter._id = { $in: subscriptionIds.map((id) => new mongoose.Types.ObjectId(id)) };
    }
    const subscriptions = await PushSubscription.find(filter);
    return await deliverToSubscriptions(subscriptions, payload);
  } catch (err) {
    logger.error({ err }, 'Error in sendPushBroadcast');
    return { targeted: 0, sent: 0, failed: 0, errors: [] };
  }
}

export async function getPushSubscriptionStats(coupleId?: string | mongoose.Types.ObjectId): Promise<{
  totalDevices: number;
  uniqueUsers: number;
  devices: Array<{
    id: string;
    userId: string;
    userName: string;
    role: string;
    userAgent: string;
    deviceName?: string;
    endpointHost: string;
    createdAt: Date;
    updatedAt: Date;
  }>;
}> {
  const filter = coupleId ? { coupleId: new mongoose.Types.ObjectId(coupleId) } : {};
  const subs = await PushSubscription.find(filter)
    .populate('userId', 'name role')
    .sort({ updatedAt: -1 })
    .lean();
  const uniqueUsers = new Set(
    subs.map((s: any) => s.userId?._id?.toString() || s.userId?.toString()).filter(Boolean)
  ).size;

  const devices = subs.map((s: any) => {
    let endpointHost = '';
    try {
      endpointHost = s.endpoint ? new URL(s.endpoint).host : '';
    } catch {
      endpointHost = '';
    }
    return {
      id: s._id.toString(),
      userId: s.userId?._id?.toString() || s.userId?.toString() || '',
      userName: s.userId?.name || 'Unknown',
      role: s.userId?.role || '',
      userAgent: s.userAgent || '',
      deviceName: s.deviceName || '',
      endpointHost,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  });

  return { totalDevices: subs.length, uniqueUsers, devices };
}
