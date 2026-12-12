import fs from 'fs';
import path from 'path';
import { Router, Response } from 'express';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { requireCouple } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { AuthenticatedRequest } from '../../types';
import { Memory } from '../../models/Memory';
import { MediaAsset } from '../../models/MediaAsset';
import { Post } from '../../models/Post';
import { Story } from '../../models/Story';
import { Trip } from '../../models/Trip';
import { Journal } from '../../models/Journal';
import { LoveLetter } from '../../models/LoveLetter';
import { env } from '../../config/env';
import { sendSuccess, sendError } from '../../utils/response';
import { redisService } from '../../services/redis.service';

const router = Router();

const MEMORY_CATEGORIES = [
  'Photos',
  'Videos',
  'Screenshots',
  'Trips',
  'Dates',
  'Birthdays',
  'Special Moments',
  'Sad Moments',
] as const;

async function invalidateMemoriesCache(couple: any, userId: string, memoryId?: string): Promise<void> {
  const userIds = redisService.getCoupleUserIds(couple, userId);
  const categories = ['All', ...MEMORY_CATEGORIES];
  const keys: string[] = [];
  for (const uid of userIds) {
    for (const cat of categories) {
      keys.push(redisService.userKey(uid, 'memories', cat));
    }
    if (memoryId) {
      keys.push(redisService.userKey(uid, 'memory', memoryId));
    }
  }
  await redisService.delMany(keys);
}

function isPersistentMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(blob:|data:)/i.test(trimmed)) return false;
  return /^https?:\/\/.+/i.test(trimmed) || trimmed.startsWith('/uploads/');
}

const persistentUrlSchema = z
  .string()
  .trim()
  .refine(isPersistentMediaUrl, 'Image URL must be a persistent http(s) or uploaded storage URL (temporary blob/data URLs are not allowed).');

const createMemorySchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Memory title is required').max(200),
    description: z.string().max(10000).optional().default(''),
    date: z
      .string()
      .trim()
      .min(4, 'Valid date is required')
      .refine((v) => !isNaN(new Date(v).getTime()), 'Invalid memory date'),
    time: z.string().trim().max(40).optional().default(''),
    location: z.string().trim().max(200).optional().default(''),
    category: z.enum(MEMORY_CATEGORIES).optional().default('Photos'),
    mediaUrls: z.array(persistentUrlSchema).max(30).optional().default([]),
    imageCaptions: z.array(z.string().max(500)).max(30).optional().default([]),
    coverUrl: z
      .union([persistentUrlSchema, z.literal('')])
      .optional(),
    tags: z.array(z.string().trim().max(60)).max(30).optional().default([]),
    isFavorite: z.boolean().optional().default(false),
  }),
});

const updateMemorySchema = z.object({
  params: z.object({
    id: z.string().trim().min(1),
  }),
  body: z.object({
    title: z.string().trim().min(1, 'Memory title is required').max(200).optional(),
    description: z.string().max(10000).optional(),
    date: z
      .string()
      .trim()
      .refine((v) => !isNaN(new Date(v).getTime()), 'Invalid memory date')
      .optional(),
    time: z.string().trim().max(40).optional(),
    location: z.string().trim().max(200).optional(),
    category: z.enum(MEMORY_CATEGORIES).optional(),
    mediaUrls: z.array(persistentUrlSchema).max(30).optional(),
    imageCaptions: z.array(z.string().max(500)).max(30).optional(),
    coverUrl: z.union([persistentUrlSchema, z.literal('')]).optional(),
    tags: z.array(z.string().trim().max(60)).max(30).optional(),
  }),
});

function sanitizeMediaPayload(
  mediaUrls: string[] = [],
  imageCaptions: string[] = [],
  coverUrl?: string
) {
  const seen = new Set<string>();
  const cleanUrls: string[] = [];
  const cleanCaptions: string[] = [];

  mediaUrls.forEach((rawUrl, idx) => {
    const trimmed = rawUrl.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    cleanUrls.push(trimmed);
    cleanCaptions.push((imageCaptions[idx] || '').trim());
  });

  const resolvedCover =
    (coverUrl && coverUrl.trim() && cleanUrls.includes(coverUrl.trim())
      ? coverUrl.trim()
      : cleanUrls[0] || coverUrl?.trim() || '');

  return {
    mediaUrls: cleanUrls,
    imageCaptions: cleanCaptions,
    coverUrl: resolvedCover,
  };
}

/**
 * Safely cleans up orphaned uploaded files/MediaAssets when a memory is deleted,
 * only if no other record across the couple sanctuary references those URLs.
 */
async function cleanupOrphanedMemoryMedia(coupleId: string, candidateUrls: string[]): Promise<void> {
  const uniqueUrls = Array.from(new Set(candidateUrls.map((u) => u.trim()).filter(Boolean)));
  if (uniqueUrls.length === 0) return;

  const coupleObjId = new mongoose.Types.ObjectId(coupleId);

  for (const url of uniqueUrls) {
    try {
      const [inMemories, inPosts, inStories, inTrips, inJournals, inLetters] = await Promise.all([
        Memory.exists({ coupleId: coupleObjId, $or: [{ mediaUrls: url }, { coverUrl: url }] }),
        Post.exists({ coupleId: coupleObjId, mediaUrls: url }),
        Story.exists({ coupleId: coupleObjId, mediaUrl: url }),
        Trip.exists({ coupleId: coupleObjId, $or: [{ photos: url }, { coverPhoto: url }, { coverUrl: url }] }),
        Journal.exists({ coupleId: coupleObjId, photos: url }),
        LoveLetter.exists({ coupleId: coupleObjId, photos: url }),
      ]);

      if (inMemories || inPosts || inStories || inTrips || inJournals || inLetters) {
        continue;
      }

      const asset = await MediaAsset.findOne({ coupleId: coupleObjId, url });
      if (asset) {
        const categories = Array.isArray(asset.categories) ? asset.categories : [];
        const hasOtherSections = categories.some(
          (cat: string) => cat !== 'memories' && cat !== 'uncategorized'
        );

        // Preserve asset if it belongs to another library section (e.g. gallery, feed, trips)
        if (hasOtherSections) {
          continue;
        }

        if (asset.storageProvider === 'cloudinary' && asset.storageKey) {
          try {
            await cloudinary.uploader.destroy(asset.storageKey, {
              resource_type: asset.mediaType === 'video' ? 'video' : 'image',
            });
          } catch {
            // Best-effort Cloudinary cleanup
          }
        } else if (asset.storageProvider === 'local' && asset.storageKey) {
          const localPath = path.resolve(process.cwd(), env.UPLOAD_DIR, path.basename(asset.storageKey));
          if (fs.existsSync(localPath)) {
            try {
              fs.unlinkSync(localPath);
            } catch {
              // ignore
            }
          }
        }

        await MediaAsset.deleteOne({ _id: asset._id });
      } else if (url.startsWith('/uploads/')) {
        const localPath = path.resolve(process.cwd(), env.UPLOAD_DIR, path.basename(url));
        if (fs.existsSync(localPath)) {
          try {
            fs.unlinkSync(localPath);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // Never fail memory deletion due to storage cleanup
    }
  }
}

// GET memories (with optional category filter)
router.get('/', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const category = (req.query.category as string | undefined) || 'All';
    const cacheKey = redisService.userKey(req.user!.id, 'memories', category);
    const cached = await redisService.getJson<any[]>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const query: Record<string, unknown> = {
      coupleId: new mongoose.Types.ObjectId(req.couple!.id),
    };

    if (category && category !== 'All') {
      query.category = category;
    }

    const memories = await Memory.find(query).sort({ date: -1, createdAt: -1 }).lean();
    const payload = memories.map((m: any) => ({
      ...m,
      id: m._id.toString(),
      _id: undefined,
      __v: undefined,
    }));
    void redisService.setJson(cacheKey, payload, 60);
    return sendSuccess(res, payload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch memories';
    return sendError(res, msg, 500);
  }
});

// GET single memory by ID
router.get('/:id', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return sendError(res, 'Memory not found', 404);
    }

    const cacheKey = redisService.userKey(req.user!.id, 'memory', req.params.id);
    const cached = await redisService.getJson<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const memory = await Memory.findOne({
      _id: req.params.id,
      coupleId: req.couple!.id,
    });

    if (!memory) return sendError(res, 'Memory not found', 404);
    const payload = memory.toJSON();
    void redisService.setJson(cacheKey, payload, 120);
    return sendSuccess(res, payload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch memory';
    return sendError(res, msg, 500);
  }
});

// POST create memory (both partners)
router.post(
  '/',
  authenticate,
  requireCouple,
  validate(createMemorySchema),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        title,
        description = '',
        date,
        time = '',
        location = '',
        category = 'Photos',
        mediaUrls = [],
        imageCaptions = [],
        coverUrl,
        tags = [],
      } = req.body;

      const media = sanitizeMediaPayload(mediaUrls, imageCaptions, coverUrl);

      const memory = await Memory.create({
        coupleId: new mongoose.Types.ObjectId(req.couple!.id),
        title,
        description,
        date: new Date(date).toISOString(),
        time,
        location,
        category,
        mediaUrls: media.mediaUrls,
        imageCaptions: media.imageCaptions,
        coverUrl: media.coverUrl,
        tags: Array.from(new Set(tags.map((t: string) => t.trim()).filter(Boolean))),
        isFavorite: Boolean(req.body.isFavorite),
        addedById: new mongoose.Types.ObjectId(req.user!.id),
        likes: 0,
        commentsCount: 0,
      });

      await invalidateMemoriesCache(req.couple, req.user!.id, memory._id.toString());

      return sendSuccess(res, memory.toJSON(), 'Memory saved', 201);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save memory';
      return sendError(res, msg, 500);
    }
  }
);

// PATCH update existing memory (creator only; preserves original createdAt)
router.patch(
  '/:id',
  authenticate,
  requireCouple,
  validate(updateMemorySchema),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return sendError(res, 'Memory not found', 404);
      }

      const existing = await Memory.findOne({
        _id: req.params.id,
        coupleId: req.couple!.id,
      });

      if (!existing) {
        return sendError(res, 'Memory not found', 404);
      }

      if (existing.addedById && existing.addedById.toString() !== req.user!.id) {
        return sendError(res, 'Forbidden: You can only edit memories you created.', 403, 'FORBIDDEN');
      }

      const updates: Record<string, unknown> = {};
      if (req.body.title !== undefined) updates.title = req.body.title;
      if (req.body.description !== undefined) updates.description = req.body.description;
      if (req.body.date !== undefined) updates.date = new Date(req.body.date).toISOString();
      if (req.body.time !== undefined) updates.time = req.body.time;
      if (req.body.location !== undefined) updates.location = req.body.location;
      if (req.body.category !== undefined) updates.category = req.body.category;
      if (req.body.tags !== undefined) {
        updates.tags = Array.from(
          new Set((req.body.tags as string[]).map((t) => t.trim()).filter(Boolean))
        );
      }

      let removedUrls: string[] = [];
      if (req.body.mediaUrls !== undefined || req.body.imageCaptions !== undefined || req.body.coverUrl !== undefined) {
        const nextUrls = req.body.mediaUrls !== undefined ? req.body.mediaUrls : existing.mediaUrls;
        const nextCaptions =
          req.body.imageCaptions !== undefined
            ? req.body.imageCaptions
            : ((existing as any).imageCaptions || []);
        const nextCover =
          req.body.coverUrl !== undefined ? req.body.coverUrl : existing.coverUrl;

        const media = sanitizeMediaPayload(nextUrls, nextCaptions, nextCover);
        updates.mediaUrls = media.mediaUrls;
        updates.imageCaptions = media.imageCaptions;
        updates.coverUrl = media.coverUrl;

        const prevUrls = [...(existing.mediaUrls || []), existing.coverUrl].filter(Boolean);
        const keptSet = new Set([...media.mediaUrls, media.coverUrl].filter(Boolean));
        removedUrls = prevUrls.filter((u) => !keptSet.has(u));
      }

      const updated = await Memory.findOneAndUpdate(
        { _id: existing._id, coupleId: req.couple!.id },
        { $set: updates },
        { new: true }
      );

      if (removedUrls.length > 0) {
        void cleanupOrphanedMemoryMedia(req.couple!.id, removedUrls);
      }

      await invalidateMemoriesCache(req.couple, req.user!.id, existing._id.toString());

      return sendSuccess(res, updated!.toJSON(), 'Memory updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update memory';
      return sendError(res, msg, 500);
    }
  }
);

// POST toggle favorite (both partners)
router.post('/:id/favorite', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const memory = await Memory.findOne({ _id: req.params.id, coupleId: req.couple!.id });
    if (!memory) return sendError(res, 'Memory not found', 404);

    memory.isFavorite = !memory.isFavorite;
    await memory.save();
    await invalidateMemoriesCache(req.couple, req.user!.id, memory._id.toString());

    return sendSuccess(res, memory.toJSON());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to favorite memory';
    return sendError(res, msg, 500);
  }
});

// POST toggle like on memory (both partners)
router.post('/:id/like', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const memory = await Memory.findOne({ _id: req.params.id, coupleId: req.couple!.id });
    if (!memory) return sendError(res, 'Memory not found', 404);

    const likedBy = memory.likedBy || [];
    const existingIndex = likedBy.findIndex((id: any) => id.toString() === userId);
    if (existingIndex > -1) {
      likedBy.splice(existingIndex, 1);
      memory.likes = Math.max(0, (memory.likes || 1) - 1);
    } else {
      likedBy.push(new mongoose.Types.ObjectId(userId));
      memory.likes = (memory.likes || 0) + 1;
    }

    memory.likedBy = likedBy;
    await memory.save();
    await invalidateMemoriesCache(req.couple, req.user!.id, memory._id.toString());
    return sendSuccess(res, memory.toJSON());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to like memory';
    return sendError(res, msg, 500);
  }
});

// POST add comment to memory (both partners)
router.post('/:id/comment', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) return sendError(res, 'Comment text is required', 400);

    const user = req.user!;
    const memory = await Memory.findOne({ _id: req.params.id, coupleId: req.couple!.id });
    if (!memory) return sendError(res, 'Memory not found', 404);

    memory.comments = memory.comments || [];
    memory.comments.push({
      userId: new mongoose.Types.ObjectId(user.id),
      userName: user.name,
      userAvatar: user.avatar || '',
      text,
      createdAt: new Date().toISOString(),
    });
    memory.commentsCount = memory.comments.length;

    await memory.save();
    await invalidateMemoriesCache(req.couple, req.user!.id, memory._id.toString());
    return sendSuccess(res, memory.toJSON());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to add comment';
    return sendError(res, msg, 500);
  }
});

// DELETE memory (creator only; safe orphaned image cleanup)
router.delete(
  '/:id',
  authenticate,
  requireCouple,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return sendError(res, 'Memory not found', 404);
      }

      const existing = await Memory.findOne({
        _id: req.params.id,
        coupleId: req.couple!.id,
      });

      if (!existing) return sendError(res, 'Memory not found', 404);

      if (existing.addedById && existing.addedById.toString() !== req.user!.id) {
        return sendError(res, 'Forbidden: You can only delete memories you created.', 403, 'FORBIDDEN');
      }

      await Memory.deleteOne({ _id: existing._id, coupleId: req.couple!.id });
      await invalidateMemoriesCache(req.couple, req.user!.id, req.params.id);

      const candidateUrls = [...(existing.mediaUrls || []), existing.coverUrl].filter(Boolean);
      await cleanupOrphanedMemoryMedia(req.couple!.id, candidateUrls);

      return sendSuccess(res, { id: req.params.id }, 'Memory deleted');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete memory';
      return sendError(res, msg, 500);
    }
  }
);

export const memoryRoutes = router;
