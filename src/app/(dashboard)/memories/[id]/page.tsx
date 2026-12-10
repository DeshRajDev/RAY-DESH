'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  MapPin,
  Maximize2,
  Pencil,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { Memory } from '@/types';
import { memoryService } from '@/services/memory.service';
import { ApiClient } from '@/services/api/client';
import { formatDate } from '@/lib/date-utils';
import { isCurrentUser } from '@/lib/identity';
import { MemoryFormModal } from '@/components/memories/memory-form-modal';

const FALLBACK_MEMORY_IMAGE =
  'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?w=800&auto=format&fit=crop&q=80';

export default function MemoryDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, openMediaViewer, triggerHeartEffect } = useApp();
  const [memory, setMemory] = useState<Memory | null>(null);
  const canManage = Boolean(memory && isCurrentUser(memory.addedById, user));
  const memoryId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [isLoading, setIsLoading] = useState(Boolean(memoryId));
  const [slideIndex, setSlideIndex] = useState(0);
  const [isEditOpen, setIsEditOpen] = useState(false);

  useEffect(() => {
    if (!memoryId) return;
    let active = true;
    memoryService
      .getMemoryById(memoryId)
      .then((res) => {
        if (active) setMemory(res.data ?? null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const unsubscribe = memoryService.subscribe((updatedList) => {
      const found = updatedList.find((m) => m.id === memoryId);
      if (found) setMemory(found);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [memoryId]);

  const resolvedUrls = useMemo(() => {
    if (!memory) return [];
    const raw = (
      memory.mediaUrls && memory.mediaUrls.length > 0
        ? memory.mediaUrls
        : memory.coverUrl
        ? [memory.coverUrl]
        : []
    ).filter(Boolean);
    return raw.map((u) => ApiClient.resolveAssetUrl(u));
  }, [memory]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-8 py-12 text-center">
        <p className="text-sm text-[#777777]">Loading memory details...</p>
      </div>
    );
  }

  if (!memory) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-8 py-12 text-center space-y-4">
        <p className="text-sm text-[#888888]">Memory not found or has been removed.</p>
        <Link href="/memories" className="clay-btn clay-btn-secondary px-4 py-2 text-xs">
          Back to Our Memories
        </Link>
      </div>
    );
  }

  const safeSlide = Math.min(slideIndex, Math.max(0, resolvedUrls.length - 1));
  const activeUrl = resolvedUrls[safeSlide] || FALLBACK_MEMORY_IMAGE;
  const activeIsVideo =
    resolvedUrls.length > 0 &&
    (/\.(mp4|webm|mov|m4v|ogg|mkv|3gp)(\?|#|$)/i.test(activeUrl.toLowerCase()) ||
      activeUrl.toLowerCase().includes('/video/upload/'));
  const activeCaption = memory.imageCaptions?.[safeSlide];
  const isSpecialMoment = memory.category === 'Special Moments';
  const isSadMoment = memory.category === 'Sad Moments';

  const handleToggleFavorite = async () => {
    const updated = await memoryService.toggleFavorite(memory.id);
    setMemory(updated.data ?? null);
    triggerHeartEffect();
  };

  const handleDelete = async () => {
    if (!canManage) return;
    if (confirm(`Delete "${memory.title}" from Our Memories?`)) {
      await memoryService.deleteMemory(memory.id);
      router.push('/memories');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-8 py-6 space-y-6">
      {/* Back button */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/memories"
          className="inline-flex items-center gap-2 text-xs font-mono text-[#777777] hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Memory Vault
        </Link>

        {canManage && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              className="clay-btn clay-btn-secondary px-3.5 py-1.5 text-xs flex items-center gap-1.5"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Memory</span>
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="clay-btn clay-btn-danger px-3.5 py-1.5 text-xs flex items-center gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Container */}
      <div
        className={`rounded-3xl bg-[#0F0F0F] overflow-hidden shadow-xl ${
          isSpecialMoment
            ? 'border border-amber-200/35'
            : isSadMoment
            ? 'border border-sky-300/25'
            : 'border border-white/10'
        }`}
      >
        {/* Multi-photo Header Carousel */}
        <div
          className="relative h-80 sm:h-[440px] w-full cursor-pointer bg-black"
          onClick={() =>
            openMediaViewer(resolvedUrls.length > 0 ? resolvedUrls : [activeUrl], safeSlide, {
              title: memory.title,
              description: memory.description,
              location: memory.location,
              date: formatDate(memory.date, 'medium'),
              captions: memory.imageCaptions,
            })
          }
        >
          {activeIsVideo ? (
            <video
              key={activeUrl}
              src={activeUrl}
              controls
              playsInline
              onClick={(e) => e.stopPropagation()}
              className="h-full w-full object-cover"
            />
          ) : (
            <img
              src={activeUrl}
              alt={memory.title}
              className="h-full w-full object-cover transition-all duration-500"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F0F] via-transparent to-black/30" />

          {/* Top-right favorite & expand */}
          <div className="absolute top-4 right-4 flex items-center gap-2">
            {resolvedUrls.length > 1 && (
              <span className="rounded-full bg-black/65 backdrop-blur-md border border-white/15 px-2.5 py-1 text-xs font-mono text-white">
                {safeSlide + 1} / {resolvedUrls.length}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openMediaViewer(resolvedUrls.length > 0 ? resolvedUrls : [activeUrl], safeSlide, {
                  title: memory.title,
                  description: memory.description,
                  location: memory.location,
                  date: formatDate(memory.date, 'medium'),
                  captions: memory.imageCaptions,
                });
              }}
              aria-label="Open fullscreen"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white hover:bg-white hover:text-black transition-all"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleToggleFavorite();
              }}
              aria-label="Toggle favorite"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white hover:scale-110 active:scale-95 transition-all"
            >
              <Heart className={`h-5 w-5 ${memory.isFavorite ? 'fill-white text-white' : 'text-[#AAAAAA]'}`} />
            </button>
          </div>

          {resolvedUrls.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIndex((prev) => (prev - 1 + resolvedUrls.length) % resolvedUrls.length);
                }}
                aria-label="Previous photo"
                className="absolute left-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 border border-white/20 text-white hover:bg-white hover:text-black transition-all"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIndex((prev) => (prev + 1) % resolvedUrls.length);
                }}
                aria-label="Next photo"
                className="absolute right-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 border border-white/20 text-white hover:bg-white hover:text-black transition-all"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          {activeCaption && (
            <div className="absolute bottom-4 left-4 right-4 flex justify-center pointer-events-none">
              <span className="rounded-full bg-black/75 backdrop-blur-md border border-white/15 px-3.5 py-1 text-xs text-white">
                {activeCaption}
              </span>
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-10 space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-mono ${
                  isSpecialMoment
                    ? 'bg-amber-200/20 text-amber-100 border border-amber-200/40'
                    : 'bg-white/10 text-white'
                }`}
              >
                {isSpecialMoment && <Sparkles className="h-3 w-3" />}
                <span>{memory.category}</span>
              </span>
              <span className="text-xs font-mono text-[#777777]">
                Preserved on {formatDate(memory.createdAt, 'medium')}
              </span>
              {memory.updatedAt && memory.updatedAt !== memory.createdAt && (
                <span className="text-xs font-mono text-[#666666]">
                  · Updated {formatDate(memory.updatedAt, 'medium')}
                </span>
              )}
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-white font-light">
              {memory.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-mono text-[#888888] border-y border-white/5 py-4">
            {memory.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-white" />
                {memory.location}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-white" />
              {formatDate(memory.date, 'long')}
            </span>
            {memory.time && (
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-white" />
                {memory.time}
              </span>
            )}
          </div>

          {memory.description && (
            <div className="prose prose-invert max-w-none">
              <p className="text-base text-[#CCCCCC] font-light leading-relaxed whitespace-pre-wrap">
                {memory.description}
              </p>
            </div>
          )}

          {/* Tags */}
          {memory.tags && memory.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-4">
              <Tag className="h-3.5 w-3.5 text-[#666666]" />
              {memory.tags.map((tag) => (
                <span key={tag} className="text-xs font-mono text-[#777777] bg-white/5 px-2.5 py-1 rounded-lg">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Desh-Only Edit Modal */}
      {canManage && (
        <MemoryFormModal
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          initialMemory={memory}
          onSaved={(updated) => {
            setMemory(updated);
            triggerHeartEffect();
          }}
        />
      )}
    </div>
  );
}
