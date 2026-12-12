import { Router, Response } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireCouple } from '../../middleware/authorize';
import { AuthenticatedRequest } from '../../types';
import { Couple } from '../../models/Couple';
import { sendSuccess, sendError } from '../../utils/response';
import { redisService } from '../../services/redis.service';

const router = Router();

// GET current couple sanctuary data
router.get('/', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const cacheKey = redisService.userKey(req.user!.id, 'couple', req.couple!.id);
    const cached = await redisService.getJson<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const couple = await Couple.findById(req.couple!.id).populate('partner1 partner2');
    if (!couple) {
      return sendError(res, 'Couple sanctuary not found', 404);
    }
    const payload = couple.toJSON();
    void redisService.setJson(cacheKey, payload, 120);
    return sendSuccess(res, payload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch couple';
    return sendError(res, msg, 500);
  }
});

// PATCH couple settings
router.patch('/settings', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const allowedFields = [
      'anniversaryDate',
      'relationshipStartDate',
      'theme',
      'customTitle',
      'coupleAvatar',
      'soundEnabled',
      'privacyPinEnabled',
    ];

    const body = (req as AuthenticatedRequest).body || {};
    const updates: Record<string, unknown> = {};
    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        updates[key] = body[key];
      }
    }

    const updated = await Couple.findByIdAndUpdate(req.couple!.id, updates, { new: true }).populate('partner1 partner2');

    const userIds = redisService.getCoupleUserIds(req.couple, req.user!.id);
    await redisService.delMany(userIds.map((uid) => redisService.userKey(uid, 'couple', req.couple!.id)));

    return sendSuccess(res, updated?.toJSON(), 'Couple sanctuary settings updated');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update couple settings';
    return sendError(res, msg, 500);
  }
});

export const coupleRoutes = router;
