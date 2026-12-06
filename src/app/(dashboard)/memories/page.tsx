'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Plus,
  Camera,
  Heart,
  MapPin,
  Calendar,
  Clock,
  Search,
  Sparkles,
  Pencil,
  Play,
  Trash2,
  Images,
} from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { Memory, MemoryCategory } from '@/types';
import { memoryService } from '@/services/memory.service';
import { ApiClient } from '@/services/api/client';
import { EmptyState } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/date-utils';
import { isDeshAdmin } from '@/lib/identity';
import { MemoryFormModal } from '@/components/memories/memory-form-modal';

const CATEGORIES: MemoryCategory[] = [
  'All',
  'Photos',
  'Videos',
  'Screenshots',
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
    /\.(mp4|webm|mov|m4v|ogg|mkv|3gp)(\?|#|$)/i.test(lower) ||
    lower.includes('/video/upload/')
  );
}

export default function MemoriesPage() {
  const { user, openMediaViewer, triggerHeartEffect } = useApp();
  const canManage = isDeshAdmin(user);

  const [memories, setMemories] = useState<Memory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<MemoryCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<Memory | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    memoryService
      .getMemories(selectedCategory)
      .then((res) => {
        if (!active) return;
        setMemories(res.data ?? []);
        setIsLoading(false);
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });

    const unsubscribe = memoryService.subscribe((updated) => {
      if (selectedCategory === 'All') setMemories(updated);
      else setMemories(updated.filter((m) => m.category === selectedCategory));
    });

    const handleRefresh = () => {
      if (document.visibilityState === 'visible') {
        void memoryService.getMemories(selectedCategory).then((res) => {
          if (active && res.data) setMemories(res.data);
        });
      }
    };
    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleRefresh);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleRefresh);
    };
  }, [selectedCategory]);

  const handleOpenCreate = () => {
    if (!canManage) return;
    setEditingMemory(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (e: React.MouseEvent, memory: Memory) => {
    e.stopPropagation();
    if (!canManage) return;
    setEditingMemory(memory);
    setIsFormModalOpen(true);
  };

  const handleDeleteMemory = async (e: React.MouseEvent, memory: Memory) => {
    e.stopPropagation();
    if (!canManage || deletingId) return;
    if (!confirm(`Delete "${memory.title}" from Our Memories?`)) return;

    setDeletingId(memory.id);
    try {
      await memoryService.deleteMemory(memory.id);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete memory.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleFavorite = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await memoryService.toggleFavorite(id);
    triggerHeartEffect(e.clientX, e.clientY);
  };

  const filteredMemories = memories.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.title.toLowerCase().includes(q) ||
      (m.description || '').toLowerCase().includes(q) ||
      (m.location || '').toLowerCase().includes(q) ||
      (m.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-6 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#777777] mb-1">
            <Camera className="h-3.5 w-3.5 text-white" />
            <span>Encrypted Vault</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-light text-white">Our Memory Vault</h1>
          <p className="text-xs sm:text-sm text-[#777777] font-light">
            Every snapshot, trip, and precious memory preserved forever
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleOpenCreate}
              className="clay-btn clay-btn-primary px-5 py-2.5 text-xs font-medium flex items-center gap-2"
            >
              <Plus className="h-4 w-4" />
              <span>Add Memory</span>
            </button>
          </div>
        )}
      </div>

      {/* Category Pills & Search Bar */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                if (cat !== selectedCategory) {
                  setIsLoading(true);
                  setSelectedCategory(cat);
                }
              }}
              className={`clay-pill ${selectedCategory === cat ? 'active' : 'text-[#888888] hover:text-white'}`}
            >
              {cat === 'Special Moments'
                ? '✨ Special Moments'
                : cat === 'Sad Moments'
                ? '🌧️ Sad Moments'
                : cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#666666]" />
          <input
            type="text"
            placeholder="Search memories, places, tags..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="clay-input w-full h-9 pl-9 pr-3 text-xs placeholder-[#666666]"
          />
        </div>
      </div>

      {/* Memories Grid Gallery */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="rounded-3xl overflow-hidden border border-white/5 bg-[#0F0F0F] p-4 space-y-4">
              <Skeleton className="h-48 w-full rounded-2xl" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-3/4 rounded-md" />
                <Skeleton className="h-3 w-full rounded-md" />
                <Skeleton className="h-3 w-1/2 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredMemories.length === 0 ? (
        <EmptyState
          icon={<Camera className="h-6 w-6" />}
          title="No memories yet in this category"
          description={
            canManage
              ? 'Add your own memory with photos, date, and story whenever you are ready.'
              : 'Memories added by Desh will appear here for you to revisit anytime.'
          }
          actionText={canManage ? 'Add Memory' : undefined}
          onAction={canManage ? handleOpenCreate : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredMemories.map((memory) => {
            const isSpecialMoment = memory.category === 'Special Moments';
            const isSadMoment = memory.category === 'Sad Moments';
            const resolvedUrls = (
              memory.mediaUrls && memory.mediaUrls.length > 0
                ? memory.mediaUrls
                : memory.coverUrl
                ? [memory.coverUrl]
                : []
            )
              .filter(Boolean)
              .map((u) => ApiClient.resolveAssetUrl(u));
            const coverSrc = resolvedUrls[0] || FALLBACK_MEMORY_IMAGE;
            const coverIsVideo = resolvedUrls.length > 0 && isVideoUrl(coverSrc);

            return (
              <motion.div
                key={memory.id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className={`clay-card-interactive group relative rounded-3xl overflow-hidden flex flex-col justify-between bg-[#0F0F0F] cursor-pointer ${
                  isSpecialMoment
                    ? 'border border-amber-200/35 shadow-[0_14px_40px_-15px_rgba(251,191,36,0.22)]'
                    : isSadMoment
                    ? 'border border-sky-300/25 shadow-[0_14px_40px_-15px_rgba(125,211,252,0.14)]'
                    : 'border border-white/10'
                }`}
                onClick={() =>
                  openMediaViewer(resolvedUrls.length > 0 ? resolvedUrls : [coverSrc], 0, {
                    title: memory.title,
                    description: memory.description,
                    location: memory.location,
                    date: formatDate(memory.date, 'medium'),
                    captions: memory.imageCaptions,
                  })
                }
              >
                {/* Media Thumbnail */}
                <div className="relative h-60 w-full overflow-hidden bg-black/40">
                  {coverIsVideo ? (
                    <>
                      <video
                        src={coverSrc}
                        muted
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-cover group-hover:scale-105 transition-all duration-500"
                      />
                      <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 px-2.5 py-0.5 text-[10px] font-mono text-white">
                        <Play className="h-2.5 w-2.5 fill-white" />
                        <span>Video</span>
                      </span>
                    </>
                  ) : (
                    <img
                      src={coverSrc}
                      alt={memory.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition-all duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F0F] via-transparent to-black/35" />

                  {/* Favorite & Admin Controls */}
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => handleOpenEdit(e, memory)}
                          aria-label="Edit memory"
                          title="Edit memory"
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 border border-white/15 text-[#CCCCCC] hover:text-white hover:scale-110 transition-all"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteMemory(e, memory)}
                          disabled={deletingId === memory.id}
                          aria-label="Delete memory"
                          title="Delete memory"
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 border border-white/15 text-[#CCCCCC] hover:text-rose-400 hover:scale-110 transition-all"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleToggleFavorite(e, memory.id)}
                      aria-label="Toggle favorite"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 border border-white/15 text-white hover:scale-110 active:scale-90 transition-transform"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          memory.isFavorite ? 'fill-white text-white' : 'text-[#AAAAAA]'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Category Pill */}
                  <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 max-w-[65%]">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full backdrop-blur-md px-2.5 py-0.5 text-[10px] font-mono border ${
                        isSpecialMoment
                          ? 'bg-amber-200/20 text-amber-100 border-amber-200/40'
                          : 'bg-black/60 text-[#E5E5E5] border-white/10'
                      }`}
                    >
                      {isSpecialMoment && <Sparkles className="h-2.5 w-2.5" />}
                      <span>{memory.category}</span>
                    </span>
                  </div>

                  {/* Multi-photo indicator */}
                  {resolvedUrls.length > 1 && (
                    <div className="absolute bottom-3 right-3 rounded-full bg-black/70 backdrop-blur-md border border-white/15 px-2 py-0.5 text-[10px] font-mono text-white flex items-center gap-1">
                      <Images className="h-3 w-3" />
                      <span>{resolvedUrls.length}</span>
                    </div>
                  )}
                </div>

                {/* Memory Details */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <Link
                      href={`/memories/${memory.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-serif text-lg text-white font-normal line-clamp-1 hover:underline block"
                    >
                      {memory.title}
                    </Link>
                    <p className="mt-1 text-xs text-[#888888] font-light line-clamp-2 leading-relaxed">
                      {memory.description}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#777777]">
                      {memory.location ? (
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{memory.location}</span>
                        </span>
                      ) : (
                        <span />
                      )}
                      <span className="flex items-center gap-1.5 shrink-0">
                        <Calendar className="h-3 w-3" />
                        <span>{formatDate(memory.date, 'short')}</span>
                        {memory.time && (
                          <>
                            <Clock className="h-3 w-3 ml-1" />
                            <span>{memory.time}</span>
                          </>
                        )}
                      </span>
                    </div>

                    {memory.tags && memory.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {memory.tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] font-mono text-[#666666] bg-white/5 px-2 py-0.5 rounded-md"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Desh-Only Manual Add / Edit Memory Modal */}
      {canManage && (
        <MemoryFormModal
          isOpen={isFormModalOpen}
          onClose={() => {
            setIsFormModalOpen(false);
            setEditingMemory(null);
          }}
          initialMemory={editingMemory}
          onSaved={() => triggerHeartEffect()}
        />
      )}
    </div>
  );
}
