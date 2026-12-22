import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/authenticate';
import { requireCouple } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { AuthenticatedRequest } from '../../types';
import { sendError, sendSuccess } from '../../utils/response';
import { wishesService } from './wishes.service';

const router = Router();

const listWishesSchema = z.object({
  query: z.object({
    scheduleType: z.enum(['all', 'morning', 'night']).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  }),
});

// GET /api/v1/wishes — Chronological wishes feed (newest first) with Morning/Night & date filter
router.get('/', authenticate, requireCouple, validate(listWishesSchema), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scheduleType = (req.query.scheduleType as 'all' | 'morning' | 'night' | undefined) || 'all';
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 20;

    const result = await wishesService.listWishesForCouple(req.couple!.id, {
      scheduleType,
      date,
      page,
      limit,
    });

    return sendSuccess(res, result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch wishes';
    return sendError(res, msg, 500, 'WISHES_FETCH_ERROR');
  }
});

// GET / POST /api/v1/wishes/cron/trigger — Secret-protected trigger for external cron wakeups (e.g. Render/cron-job.org)
const handleCronTrigger = async (req: Request, res: Response) => {
  const configuredSecret = env.CRON_SECRET || process.env.CRON_SECRET;
  const providedSecret = req.headers['x-cron-secret'] || req.query.secret;

  if (!configuredSecret || providedSecret !== configuredSecret) {
    return sendError(res, 'Unauthorized cron trigger', 401, 'UNAUTHORIZED_CRON');
  }

  try {
    const result = await wishesService.catchUpMissedWishes(new Date());
    return sendSuccess(res, {
      triggeredAt: new Date().toISOString(),
      ...result,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to trigger wishes cron';
    return sendError(res, msg, 500, 'WISHES_CRON_ERROR');
  }
};

router.get('/cron/trigger', handleCronTrigger);
router.post('/cron/trigger', handleCronTrigger);

export const wishRoutes = router;
