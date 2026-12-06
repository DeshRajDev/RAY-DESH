import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { requireCouple, requireDeshAdmin } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { AuthenticatedRequest } from '../../types';
import { sendSuccess, sendError } from '../../utils/response';
import { dailyThoughtsService } from './daily-thoughts.service';
import { TOTAL_DAILY_THOUGHT_DAYS } from './daily-thoughts.data';

const router = Router();

const listQuerySchema = z.object({
  query: z.object({
    includeLocked: z.enum(['true', 'false']).optional(),
  }),
});

const dayParamSchema = z.object({
  params: z.object({
    dayNumber: z.coerce.number().int().min(1),
  }),
});

const updateThoughtSchema = z.object({
  params: z.object({
    dayNumber: z.coerce.number().int().min(1),
  }),
  body: z.object({
    title: z.string().max(180).optional(),
    quote: z.string().trim().min(5, 'Quote must be at least 5 characters'),
  }),
});

const createThoughtSchema = z.object({
  body: z.object({
    dayNumber: z.coerce.number().int().min(TOTAL_DAILY_THOUGHT_DAYS + 1),
    title: z.string().max(180).optional(),
    quote: z.string().trim().min(5, 'Quote must be at least 5 characters'),
  }),
});

// GET /api/v1/daily-thoughts/today — Today's published thought for the homepage card
router.get('/today', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await dailyThoughtsService.getTodayThoughtForCouple(req.couple!.id);
    return sendSuccess(res, result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch today daily thought';
    return sendError(res, msg, 500, 'DAILY_THOUGHT_TODAY_ERROR');
  }
});

// GET /api/v1/daily-thoughts — All unlocked thoughts (and optional locked day placeholders without quotes)
router.get('/', authenticate, requireCouple, validate(listQuerySchema), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const includeLocked = req.query.includeLocked !== 'false';
    const result = await dailyThoughtsService.getAllThoughtsForCouple(req.couple!.id);
    const thoughts = includeLocked
      ? result.thoughts
      : result.thoughts.filter((t) => t.isPublished);

    return sendSuccess(res, {
      ...result,
      thoughts,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch daily thoughts';
    return sendError(res, msg, 500, 'DAILY_THOUGHTS_LIST_ERROR');
  }
});

// GET /api/v1/daily-thoughts/:dayNumber — Single unlocked day (403 if locked)
router.get('/:dayNumber', authenticate, requireCouple, validate(dayParamSchema), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const dayNumber = Number(req.params.dayNumber);
    const all = await dailyThoughtsService.getAllThoughtsForCouple(req.couple!.id);
    const item = all.thoughts.find((t) => t.dayNumber === dayNumber);

    if (!item) {
      return sendError(res, 'Daily thought not found', 404, 'DAILY_THOUGHT_NOT_FOUND');
    }

    if (!item.isPublished) {
      return sendError(res, 'This daily thought is not unlocked yet', 403, 'DAILY_THOUGHT_LOCKED');
    }

    return sendSuccess(res, item);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch daily thought';
    return sendError(res, msg, 500, 'DAILY_THOUGHT_FETCH_ERROR');
  }
});

// PATCH /api/v1/daily-thoughts/:dayNumber — Desh-only edit (preserves original createdAt & publishedAt)
router.patch(
  '/:dayNumber',
  authenticate,
  requireCouple,
  requireDeshAdmin,
  validate(updateThoughtSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const dayNumber = Number(req.params.dayNumber);
      const updated = await dailyThoughtsService.updateThoughtByDesh(req.couple!.id, dayNumber, {
        title: req.body.title,
        quote: req.body.quote,
      });

      return sendSuccess(res, updated, `Day ${dayNumber} thought updated successfully`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update daily thought';
      const status = msg.includes('not found') ? 404 : 400;
      return sendError(res, msg, status, 'DAILY_THOUGHT_UPDATE_ERROR');
    }
  }
);

// POST /api/v1/daily-thoughts — Desh-only creation for future days (9:00 AM IST)
router.post(
  '/',
  authenticate,
  requireCouple,
  requireDeshAdmin,
  validate(createThoughtSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const created = await dailyThoughtsService.createFutureThoughtByDesh(req.couple!.id, {
        dayNumber: Number(req.body.dayNumber),
        title: req.body.title,
        quote: req.body.quote,
      });

      return sendSuccess(res, created, `Day ${created.dayNumber} scheduled for 9:00 AM IST`, 201);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create future daily thought';
      const status = (err as any)?.statusCode === 409 ? 409 : 400;
      return sendError(res, msg, status, 'DAILY_THOUGHT_CREATE_ERROR');
    }
  }
);

export const dailyThoughtsRoutes = router;
