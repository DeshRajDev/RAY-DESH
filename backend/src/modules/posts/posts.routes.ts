import { Router, Response } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireCouple } from '../../middleware/authorize';
import { AuthenticatedRequest } from '../../types';
import { Post } from '../../models/Post';
import { sendSuccess, sendError } from '../../utils/response';
import { redisService } from '../../services/redis.service';
import mongoose from 'mongoose';

const router = Router();

async function invalidatePostsCache(couple: any, userId: string): Promise<void> {
  const userIds = redisService.getCoupleUserIds(couple, userId);
  await redisService.delMany(userIds.map((uid) => redisService.userKey(uid, 'posts', 'all')));
}

// GET partner feed posts
router.get('/', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const cacheKey = redisService.userKey(req.user!.id, 'posts', 'all');
    const cached = await redisService.getJson<any[]>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const posts = await Post.find({ coupleId: req.couple!.id })
      .populate('authorId', 'name avatar nickname role')
      .sort({ isPinned: -1, createdAt: -1 })
      .lean();
    const payload = posts.map((p: any) => ({
      ...p,
      id: p._id.toString(),
      _id: undefined,
      __v: undefined,
    }));
    void redisService.setJson(cacheKey, payload, 45);
    return sendSuccess(res, payload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch posts';
    return sendError(res, msg, 500);
  }
});

// POST create feed post
router.post('/', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { caption, mediaUrls = [], songTitle, songArtist, location, tags = [] } = req.body;

    const post = await Post.create({
      coupleId: new mongoose.Types.ObjectId(req.couple!.id),
      authorId: new mongoose.Types.ObjectId(req.user!.id),
      caption,
      mediaUrls,
      songTitle,
      songArtist,
      location,
      tags,
      likes: [],
      comments: [],
      isPinned: false,
    });

    await post.populate('authorId', 'name avatar nickname role');
    await invalidatePostsCache(req.couple, req.user!.id);

    return sendSuccess(res, post.toJSON(), 'Post created', 201);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create post';
    return sendError(res, msg, 500);
  }
});

// POST like/unlike post
router.post('/:id/like', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { emoji = '❤️' } = req.body;
    const post = await Post.findOne({ _id: req.params.id, coupleId: req.couple!.id });

    if (!post) return sendError(res, 'Post not found', 404);

    const existingIndex = post.likes.findIndex((l: any) => l.userId.toString() === userId);
    if (existingIndex > -1) {
      post.likes.splice(existingIndex, 1);
    } else {
      post.likes.push({
        userId: new mongoose.Types.ObjectId(userId),
        emoji,
      });
    }

    await post.save();
    await invalidatePostsCache(req.couple, req.user!.id);
    return sendSuccess(res, post.toJSON());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to like post';
    return sendError(res, msg, 500);
  }
});

// POST add comment
router.post('/:id/comment', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { text } = req.body;
    const user = req.user!;
    const post = await Post.findOne({ _id: req.params.id, coupleId: req.couple!.id });

    if (!post) return sendError(res, 'Post not found', 404);

    post.comments.push({
      userId: new mongoose.Types.ObjectId(user.id),
      userName: user.name,
      userAvatar: user.avatar,
      text,
      createdAt: new Date().toISOString(),
    });

    await post.save();
    await invalidatePostsCache(req.couple, req.user!.id);
    return sendSuccess(res, post.toJSON());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to add comment';
    return sendError(res, msg, 500);
  }
});

// DELETE post
router.delete('/:id', authenticate, requireCouple, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const post = await Post.findOneAndDelete({
      _id: req.params.id,
      coupleId: req.couple!.id,
      authorId: req.user!.id,
    });

    if (!post) return sendError(res, 'Post not found or unauthorized', 404);
    await invalidatePostsCache(req.couple, req.user!.id);

    return sendSuccess(res, { id: req.params.id }, 'Post deleted');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete post';
    return sendError(res, msg, 500);
  }
});

export const postRoutes = router;
