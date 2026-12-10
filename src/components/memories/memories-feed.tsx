'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bookmark,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Heart,
  MapPin,
  Maximize2,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { Memory, MemoryCategory } from '@/types';
import { memoryService } from '@/services/memory.service';
import { ApiClient } from '@/services/api/client';
import { formatDate } from '@/lib/date-utils';
import {
  isCurrentUser,
  isUserMatch,
  resolveAuthorAvatar,
  resolveAuthorName,
} from '@/lib/identity';
import { UserAvatar } from '@/components/ui/user-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { MemoryFormModal } from '@/components/memories/memory-form-modal';

type FeedFilter = 'All' | 'Favorites' | Exclude<MemoryCategory, 'All'>;

const FEED_FILTERS: FeedFilter[] = [
  'All',
  'Favorites',
  'Photos',
  'Videos',
  'Trips',
  'Dates',
  'Birthdays',
  'Special Moments',
  'Sad Moments',
];

const FALLBACK_MEMORY_IMAGE =
  'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?w=800&auto=format&fit=crop&q=80';

function isVideoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i.test(lower) ||
    lower.includes('/video/upload/')
  );
}

interface MemoriesFeedProps {
  memories: Memory[];
  isLoading: boolean;
}

export function MemoriesFeed({ memories, isLoading }: MemoriesFeedProps) {
  const { user, partner, openMediaViewer, triggerHeartEffect } = useApp();

  const [activeFilter, setActiveFilter] = useState<FeedFilter>('All');
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<Memory | null>(null);

  const sortedMemories = useMemo(() => {
    return [...memories].sort((a, b) => {
      const timeA = new Date(a.date || a.createdAt).getTime() || 0;
      const timeB = new Date(b.date || b.createdAt).getTime() || 0;
      if (timeB !== timeA) return timeB - timeA;
      return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
    });
  }, [memories]);

  const filteredMemories = useMemo(() => {
    return sortedMemories.filter((mem) => {
      if (activeFilter === 'Favorites' && !mem.isFavorite) return false;
      if (activeFilter !== 'All' && activeFilter !== 'Favorites' && mem.category !== activeFilter) {
        return false;
      }
      if (activeTag) {
        const lowerTag = activeTag.toLowerCase();
        const hasTag = (mem.tags || []).some((t) => t.toLowerCase() === lowerTag);
        if (!hasTag) return false;
      }
      return true;
    });
  }, [sortedMemories, activeFilter, activeTag]);

  const handleOpenCreate = () => {
    setEditingMemory(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (memory: Memory) => {
    if (!isCurrentUser(memory.addedById, user)) return;
    setEditingMemory(memory);
    setIsFormModalOpen(true);
  };

  const handleDeleteMemory = async (memory: Memory) => {
    if (!isCurrentUser(memory.addedById, user)) return;
    if (!confirm(`Delete "${memory.title}" from Our Memories?`)) return;
    try {
      await memoryService.deleteMemory(memory.id);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete memory.');
    }
  };

  return (
    <section className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[#888888] mb-1">
            <Camera className="h-3.5 w-3.5 text-white" />
            <span>Memories Feed</span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white">
              {filteredMemories.length}
            </span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl text-white font-light tracking-tight">
            Our Shared Moments
          </h2>
          <p className="text-xs sm:text-sm text-[#777777] font-light mt-0.5">
            Every memory together, displayed in our private feed
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
              onClick={handleOpenCreate}
              className="clay-btn clay-btn-primary px-4 py-2 text-xs font-medium flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Memory</span>
            </button>
          <Link
            href="/memories"
            className="clay-btn clay-btn-secondary px-4 py-2 text-xs font-medium flex items-center gap-1.5"
          >
            <span>Our Memories</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Category Filter Pills & Active Tag */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {FEED_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              className={`clay-pill shrink-0 ${
                activeFilter === filter
                  ? 'active'
                  : 'text-[#888888] hover:text-white'
              }`}
            >
              {filter === 'Favorites'
                ? '❤️ Favorites'
                : filter === 'Special Moments'
                ? '✨ Special Moments'
                : filter === 'Sad Moments'
                ? '🌧️ Sad Moments'
                : filter}
            </button>
          ))}
        </div>

        {activeTag && (
          <div className="flex items-center gap-2 text-xs font-mono text-[#AAAAAA]">
            <span>Filtering by tag:</span>
            <button
              type="button"
              onClick={() => setActiveTag(null)}
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-white hover:bg-white/20 transition-colors"
            >
              <span>#{activeTag}</span>
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Instagram-like Feed Stream */}
      {isLoading ? (
        <div className="mx-auto max-w-2xl space-y-6">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="rounded-3xl border border-white/10 bg-[#0F0F0F] p-5 space-y-4"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-32 rounded-md" />
                  <Skeleton className="h-3 w-24 rounded-md" />
                </div>
              </div>
              <Skeleton className="h-72 sm:h-96 w-full rounded-2xl" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-2/3 rounded-md" />
                <Skeleton className="h-4 w-full rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredMemories.length === 0 ? (
        <div className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#0F0F0F] p-8 sm:p-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 border border-white/10 text-white">
            <Sparkles className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-serif text-xl text-white">
              {memories.length === 0
                ? 'No Memories Captured Yet'
                : 'No Memories Match This Filter'}
            </h3>
            <p className="text-xs text-[#777777] max-w-sm mx-auto font-light leading-relaxed">
              {memories.length === 0
                ? 'Add your first shared memory in Our Memories or right here to see it appear in your home feed.'
                : 'Try switching categories or clearing the tag filter to view all of your saved memories.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('All');
                  setActiveTag(null);
                }}
                className="clay-btn clay-btn-secondary px-4 py-2 text-xs"
              >
                Show All Memories
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenCreate}
              className="clay-btn clay-btn-primary px-5 py-2 text-xs font-medium"
            >
              Add Memory
            </button>
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl space-y-6">
          {filteredMemories.map((memory) => (
            <MemoryFeedCard
              key={memory.id}
              memory={memory}
              currentUser={user}
              partner={partner}
              canManage={isCurrentUser(memory.addedById, user)}
              onEdit={() => handleOpenEdit(memory)}
              onDelete={() => void handleDeleteMemory(memory)}
              onTagClick={(tag) => setActiveTag((prev) => (prev === tag ? null : tag))}
              onOpenViewer={(urls, index) =>
                openMediaViewer(urls, index, {
                  title: memory.title,
                  description: memory.description,
                  location: memory.location,
                  date: formatDate(memory.date, 'medium'),
                  captions: memory.imageCaptions,
                })
              }
              onTriggerHeart={triggerHeartEffect}
            />
          ))}
        </div>
      )}

      {/* Add / Edit Memory Modal */}
      <MemoryFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingMemory(null);
        }}
        initialMemory={editingMemory}
        onSaved={() => {
          setActiveFilter('All');
          setActiveTag(null);
          triggerHeartEffect();
        }}
      />
    </section>
  );
}

interface MemoryFeedCardProps {
  memory: Memory;
  currentUser: ReturnType<typeof useApp>['user'];
  partner: ReturnType<typeof useApp>['partner'];
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onTagClick: (tag: string) => void;
  onOpenViewer: (urls: string[], index: number) => void;
  onTriggerHeart: (x?: number, y?: number) => void;
}

function MemoryFeedCard({
  memory,
  currentUser,
  partner,
  canManage,
  onEdit,
  onDelete,
  onTagClick,
  onOpenViewer,
  onTriggerHeart,
}: MemoryFeedCardProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [showAllComments, setShowAllComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isSendingComment, setIsSendingComment] = useState(false);

  const commentInputRef = useRef<HTMLInputElement>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mediaList = useMemo(() => {
    const raw = [
      ...(Array.isArray(memory.mediaUrls) ? memory.mediaUrls : []),
      ...(memory.coverUrl ? [memory.coverUrl] : []),
    ].filter(Boolean);
    const deduped = Array.from(new Set(raw)).map((url) =>
      ApiClient.resolveAssetUrl(url)
    );
    return deduped;
  }, [memory.mediaUrls, memory.coverUrl]);

  const safeSlideIndex = Math.min(slideIndex, Math.max(0, mediaList.length - 1));
  const activeMediaUrl = mediaList[safeSlideIndex] || FALLBACK_MEMORY_IMAGE;
  const activeCaption = memory.imageCaptions?.[safeSlideIndex];
  const hasRealMedia = mediaList.length > 0;
  const activeIsVideo = hasRealMedia && isVideoUrl(activeMediaUrl);
  const activeIsBroken = !!brokenUrls[activeMediaUrl];
  const isSpecialMoment = memory.category === 'Special Moments';
  const isSadMoment = memory.category === 'Sad Moments';

  const authorName = resolveAuthorName(memory.addedById, currentUser, partner);
  const authorAvatar = resolveAuthorAvatar(memory.addedById, currentUser, partner);
  const isLiked = (memory.likedBy || []).some((id) => isUserMatch(id, currentUser));
  const comments = memory.comments || [];
  const totalComments = Math.max(memory.commentsCount || 0, comments.length);
  const visibleComments = showAllComments ? comments : comments.slice(-2);

  const handleToggleLike = async (x?: number, y?: number) => {
    await memoryService.toggleLike(memory.id, currentUser.id);
    onTriggerHeart(x, y);
  };

  const handleDoubleTap = async (e: React.MouseEvent) => {
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setShowHeartBurst(true);
    setTimeout(() => setShowHeartBurst(false), 700);
    if (!isLiked) {
      await handleToggleLike(e.clientX, e.clientY);
    } else {
      onTriggerHeart(e.clientX, e.clientY);
    }
  };

  const handleMediaClick = () => {
    if (activeIsVideo) return;
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = null;
      onOpenViewer(hasRealMedia ? mediaList : [FALLBACK_MEMORY_IMAGE], safeSlideIndex);
    }, 220);
  };

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    await memoryService.toggleFavorite(memory.id);
    onTriggerHeart(e.clientX, e.clientY);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || isSendingComment) return;

    setIsSendingComment(true);
    try {
      await memoryService.addComment(memory.id, {
        userId: currentUser.id,
        userName: currentUser.name,
        userAvatar: currentUser.avatar,
        text: trimmed,
      });
      setCommentText('');
      setShowAllComments(true);
    } finally {
      setIsSendingComment(false);
    }
  };

  const hasLongDescription = (memory.description || '').length > 150;

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl overflow-hidden bg-[#0A0A0A]/90 ${
        isSpecialMoment
          ? 'border border-amber-200/25'
          : isSadMoment
          ? 'border border-sky-300/20'
          : 'border border-white/[0.07]'
      }`}
    >
      {/* Card Header */}
      <div className="px-4 sm:px-5 py-3.5 flex items-start sm:items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <UserAvatar src={authorAvatar} name={authorName} size="md" className="shrink-0" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 min-w-0">
              <span className="font-serif text-sm text-white font-normal truncate leading-tight">
                {authorName}
              </span>
              <span className="hidden sm:inline text-[10px] font-mono text-[#666666]">•</span>
              <span className="text-[11px] font-mono text-[#888888] truncate leading-tight">
                {formatDate(memory.date, 'short')}
                {memory.time ? ` · ${memory.time}` : ''}
              </span>
            </div>
            {memory.location ? (
              <p className="text-[11px] font-mono text-[#888888] flex items-center gap-1 truncate">
                <MapPin className="h-3 w-3 shrink-0 text-[#AAAAAA]" />
                <span className="truncate">{memory.location}</span>
              </p>
            ) : (
              <p className="text-[11px] font-mono text-[#666666] truncate">
                {memory.category}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-mono ${
              isSpecialMoment
                ? 'bg-amber-200/15 border-amber-200/35 text-amber-100'
                : 'bg-white/5 border-white/10 text-[#CCCCCC]'
            }`}
          >
            {isSpecialMoment && <Sparkles className="h-2.5 w-2.5" />}
            <span>{memory.category}</span>
          </span>
          {canManage && (
            <>
              <button
                type="button"
                onClick={onEdit}
                aria-label="Edit memory"
                title="Edit memory"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 border border-white/10 text-[#AAAAAA] hover:text-white transition-colors"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                aria-label="Delete memory"
                title="Delete memory"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 border border-white/10 text-[#AAAAAA] hover:text-rose-400 transition-colors"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
          <Link
            href={`/memories/${memory.id}`}
            className="text-[11px] font-mono text-[#888888] hover:text-white px-2.5 py-1 rounded-full bg-white/5 border border-white/10 transition-colors"
            title="Open full memory details"
          >
            Details
          </Link>
        </div>
      </div>

      {/* Media Viewport (only if memory has photos/videos) */}
      {hasRealMedia && (
        <div className="relative aspect-[4/3] w-full bg-[#060606] overflow-hidden select-none">
          {activeIsVideo ? (
            <video
              key={activeMediaUrl}
              src={activeMediaUrl}
              controls
              playsInline
              className="h-full w-full object-cover"
            />
          ) : activeIsBroken ? (
            <div
              onClick={() => onOpenViewer(mediaList, safeSlideIndex)}
              className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#666666] cursor-pointer"
            >
              <Camera className="h-8 w-8 text-[#555555]" />
              <span className="text-xs font-mono">Memory photo unavailable</span>
            </div>
          ) : (
            <img
              key={activeMediaUrl}
              src={activeMediaUrl}
              alt={memory.title}
              loading="lazy"
              onClick={handleMediaClick}
              onDoubleClick={handleDoubleTap}
              onError={() =>
                setBrokenUrls((prev) => ({ ...prev, [activeMediaUrl]: true }))
              }
              className="h-full w-full object-cover cursor-pointer transition-transform duration-500 hover:scale-[1.01]"
            />
          )}

          {/* Double-tap heart burst */}
          <AnimatePresence>
            {showHeartBurst && (
              <motion.div
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1.15, opacity: 1 }}
                exit={{ scale: 1.4, opacity: 0 }}
                transition={{ duration: 0.35 }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <Heart className="h-20 w-20 fill-white text-white drop-shadow-[0_6px_25px_rgba(0,0,0,0.85)]" />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Slide counter & Fullscreen Expand button */}
          <div className="absolute top-3 right-3 flex items-center gap-1.5">
            {mediaList.length > 1 && (
              <span className="rounded-full bg-black/70 backdrop-blur-md border border-white/15 px-2.5 py-0.5 text-[11px] font-mono text-white">
                {safeSlideIndex + 1} / {mediaList.length}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenViewer(mediaList, safeSlideIndex);
              }}
              aria-label="View full screen"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-white hover:text-black transition-colors"
              title="Expand photo"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Per-photo optional caption overlay */}
          {activeCaption && (
            <div className="pointer-events-none absolute bottom-8 inset-x-4 flex justify-center">
              <span className="rounded-full bg-black/75 backdrop-blur-md border border-white/15 px-3 py-1 text-[11px] text-white">
                {activeCaption}
              </span>
            </div>
          )}

          {/* Multi-photo Carousel Arrows & Dots */}
          {mediaList.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIndex((prev) => (prev - 1 + mediaList.length) % mediaList.length);
                }}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-white hover:text-black transition-all"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIndex((prev) => (prev + 1) % mediaList.length);
                }}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-white hover:text-black transition-all"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5 pointer-events-none">
                {mediaList.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all ${
                      i === safeSlideIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/40'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Action Bar + Details + Comments */}
      <div className="p-4 sm:p-5 space-y-3">
        {/* Action Bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={(e) => handleToggleLike(e.clientX, e.clientY)}
              aria-label={isLiked ? 'Unlike memory' : 'Like memory'}
              className="flex items-center gap-1.5 text-xs text-[#CCCCCC] hover:text-white transition-colors"
            >
              <Heart
                className={`h-5 w-5 transition-transform active:scale-90 ${
                  isLiked ? 'fill-rose-500 text-rose-500' : 'text-[#CCCCCC]'
                }`}
              />
              <span className="font-mono">{memory.likes || 0}</span>
            </button>

            <button
              type="button"
              onClick={() => commentInputRef.current?.focus()}
              aria-label="Comment on memory"
              className="flex items-center gap-1.5 text-xs text-[#CCCCCC] hover:text-white transition-colors"
            >
              <MessageCircle className="h-5 w-5 text-[#CCCCCC]" />
              <span className="font-mono">{totalComments}</span>
            </button>

            <Link
              href={`/memories/${memory.id}`}
              className="hidden sm:flex text-xs font-mono text-[#888888] hover:text-white transition-colors items-center gap-1.5"
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>{formatDate(memory.date, 'long')}</span>
              {memory.time && (
                <>
                  <Clock className="h-3.5 w-3.5 ml-1 shrink-0" />
                  <span>{memory.time}</span>
                </>
              )}
            </Link>
          </div>

          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label={memory.isFavorite ? 'Remove from favorites' : 'Save to favorites'}
            title={memory.isFavorite ? 'Saved in Favorites' : 'Save to Favorites'}
            className="flex items-center gap-1.5 text-xs text-[#CCCCCC] hover:text-white transition-colors shrink-0"
          >
            <Bookmark
              className={`h-5 w-5 transition-transform active:scale-90 ${
                memory.isFavorite ? 'fill-white text-white' : 'text-[#AAAAAA]'
              }`}
            />
          </button>
        </div>

        {/* Mobile Date & Time Row */}
        <Link
          href={`/memories/${memory.id}`}
          className="flex sm:hidden flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#888888] hover:text-white transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>{formatDate(memory.date, 'long')}</span>
          </span>
          {memory.time && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>{memory.time}</span>
            </span>
          )}
        </Link>

        {/* Title & Story Details */}
        <div className="space-y-1.5">
          <Link
            href={`/memories/${memory.id}`}
            className="block font-serif text-lg sm:text-xl text-white font-normal hover:underline leading-snug"
          >
            {memory.title}
          </Link>

          {memory.description && (
            <p className="text-xs sm:text-sm text-[#CCCCCC] font-light leading-relaxed whitespace-pre-wrap">
              {hasLongDescription && !isDescriptionExpanded
                ? `${memory.description.slice(0, 150)}... `
                : memory.description}
              {hasLongDescription && (
                <button
                  type="button"
                  onClick={() => setIsDescriptionExpanded((prev) => !prev)}
                  className="text-[#888888] hover:text-white font-mono text-[11px] ml-1"
                >
                  {isDescriptionExpanded ? 'less' : 'more'}
                </button>
              )}
            </p>
          )}
        </div>

        {/* Tags */}
        {memory.tags && memory.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Tag className="h-3 w-3 text-[#666666] mr-0.5" />
            {memory.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onTagClick(tag)}
                className="text-[11px] font-mono text-[#999999] hover:text-white bg-white/5 hover:bg-white/10 px-2 py-0.5 rounded-md transition-colors"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {/* Comments Preview & List */}
        {comments.length > 0 && (
          <div className="pt-1 space-y-2">
            {comments.length > 2 && !showAllComments && (
              <button
                type="button"
                onClick={() => setShowAllComments(true)}
                className="text-[11px] font-mono text-[#777777] hover:text-white transition-colors"
              >
                View all {comments.length} comments
              </button>
            )}

            <div className="space-y-2">
              {visibleComments.map((c) => {
                const cName = resolveAuthorName(c.userId || c.userName, currentUser, partner, c.userName);
                const cAvatar = resolveAuthorAvatar(c.userId || c.userName, currentUser, partner, c.userAvatar);
                return (
                  <div key={c.id} className="flex items-start gap-2.5 text-xs">
                    <UserAvatar src={cAvatar} name={cName} size="xs" className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-white mr-1.5">{cName}</span>
                      <span className="text-[#CCCCCC] font-light break-words">{c.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Inline Add Comment Form */}
        <form
          onSubmit={handleAddComment}
          className="pt-1 flex items-center gap-2"
        >
          <UserAvatar src={currentUser.avatar} name={currentUser.name} size="xs" />
          <input
            ref={commentInputRef}
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder={`Add a comment as ${currentUser.name}...`}
            className="flex-1 h-9 rounded-full bg-white/[0.04] px-3.5 text-xs text-white placeholder-[#666666] focus:outline-none focus:bg-white/[0.07] transition-colors"
          />
          <button
            type="submit"
            disabled={!commentText.trim() || isSendingComment}
            aria-label="Post comment"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black disabled:opacity-35 hover:bg-[#E5E5E5] transition-all shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </motion.article>
  );
}
