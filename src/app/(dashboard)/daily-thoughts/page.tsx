'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  Calendar,
  Cloud,
  Heart,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { dailyThoughtsService } from '@/services/dailyThoughts.service';
import { DailyThought, DailyThoughtsCollectionResponse } from '@/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Modal } from '@/components/ui/modal';
import { isDeshAdmin } from '@/lib/identity';
import {
  addDaysToYMD,
  DEFAULT_JOURNEY_START_DATE,
  findInformalAddressingViolations,
  formatYMDLong,
} from '@/lib/daily-thoughts';

function formatDayNumber(day: number): string {
  return `Day ${String(day).padStart(2, '0')}`;
}

export default function DailyThoughtsPage() {
  const { user, triggerHeartEffect } = useApp();
  const canEditAsDesh = isDeshAdmin(user);

  const [data, setData] = useState<DailyThoughtsCollectionResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sortOrder, setSortOrder] = useState<'latest' | 'chronological'>('latest');
  const [searchQuery, setSearchQuery] = useState('');
  const [showLockedDays, setShowLockedDays] = useState(true);

  // Desh-only Edit modal state
  const [editingThought, setEditingThought] = useState<DailyThought | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editQuote, setEditQuote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Desh-only Add future thought modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createDayNumber, setCreateDayNumber] = useState(71);
  const [createTitle, setCreateTitle] = useState('');
  const [createQuote, setCreateQuote] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSavingCreate, setIsSavingCreate] = useState(false);

  const loadThoughts = useCallback(async () => {
    try {
      const res = await dailyThoughtsService.getAllThoughts(true);
      if (res.success && res.data) {
        setData(res.data);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThoughts();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadThoughts();
      }
    };

    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadThoughts]);

  // Auto-refresh right after next 9:00 AM IST unlock
  useEffect(() => {
    if (!data?.nextUnlockAt) return;
    const delay = new Date(data.nextUnlockAt).getTime() - Date.now() + 1500;
    if (delay <= 0 || delay > 24 * 60 * 60 * 1000) return;

    const timer = setTimeout(() => {
      void loadThoughts();
    }, delay);

    return () => clearTimeout(timer);
  }, [data?.nextUnlockAt, loadThoughts]);

  const allThoughts = useMemo(() => data?.thoughts ?? [], [data?.thoughts]);
  const journeyStartDate = data?.journeyStartDate || DEFAULT_JOURNEY_START_DATE;

  const latestUnlockedDayNumber = useMemo(() => {
    const unlocked = allThoughts.filter((t) => t.isPublished);
    if (unlocked.length === 0) return null;
    return unlocked[unlocked.length - 1].dayNumber;
  }, [allThoughts]);

  const nextAvailableFutureDay = useMemo(() => {
    const maxExisting = allThoughts.reduce((max, t) => Math.max(max, t.dayNumber), 70);
    return maxExisting + 1;
  }, [allThoughts]);

  const visibleThoughts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = allThoughts.filter((t) => {
      if (!t.isPublished && !showLockedDays) return false;
      if (!query) return true;

      const dayLabel = `day ${t.dayNumber} day ${String(t.dayNumber).padStart(2, '0')}`;
      const dateMatch = t.formattedDate.toLowerCase().includes(query);
      const dayMatch = dayLabel.includes(query);
      const titleMatch = t.isPublished && t.title
        ? t.title.toLowerCase().includes(query)
        : false;
      const quoteMatch = t.isPublished && t.quote
        ? t.quote.toLowerCase().includes(query)
        : false;

      return dayMatch || dateMatch || titleMatch || quoteMatch;
    });

    if (sortOrder === 'latest') {
      const unlocked = filtered.filter((t) => t.isPublished).sort((a, b) => b.dayNumber - a.dayNumber);
      const locked = filtered.filter((t) => !t.isPublished).sort((a, b) => a.dayNumber - b.dayNumber);
      return [...unlocked, ...locked];
    }

    return [...filtered].sort((a, b) => a.dayNumber - b.dayNumber);
  }, [allThoughts, searchQuery, showLockedDays, sortOrder]);

  const scrollToLatest = () => {
    if (!latestUnlockedDayNumber) return;
    const el = document.getElementById(`thought-day-${latestUnlockedDayNumber}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const openEditModal = (thought: DailyThought) => {
    if (!canEditAsDesh) return;
    setEditingThought(thought);
    setEditTitle(thought.title || '');
    setEditQuote(thought.quote || '');
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditAsDesh || !editingThought || isSavingEdit) return;

    const trimmedQuote = editQuote.trim();
    const trimmedTitle = editTitle.trim();
    if (trimmedQuote.length < 5) {
      setEditError('Please write at least 5 characters for the thought.');
      return;
    }

    const violations = Array.from(
      new Set([
        ...findInformalAddressingViolations(trimmedTitle),
        ...findInformalAddressingViolations(trimmedQuote),
      ])
    );
    if (violations.length > 0) {
      setEditError(
        `Please use respectful addressing (Aap/Aapko/Aapki/Aapka/Aapse/Aapke) instead of: ${violations.join(', ')}`
      );
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);
    try {
      const res = await dailyThoughtsService.updateThought(editingThought.dayNumber, {
        title: trimmedTitle,
        quote: trimmedQuote,
      });

      if (res.success && res.data) {
        const updatedItem = res.data;
        setData((prev) =>
          prev
            ? {
                ...prev,
                thoughts: (prev.thoughts || []).map((t) =>
                  t.dayNumber === updatedItem.dayNumber ? updatedItem : t
                ),
              }
            : prev
        );
        setEditingThought(null);
        triggerHeartEffect();
      }
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Failed to update thought.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const openCreateModal = () => {
    if (!canEditAsDesh) return;
    setCreateDayNumber(nextAvailableFutureDay);
    setCreateTitle('');
    setCreateQuote('');
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateFutureThought = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditAsDesh || isSavingCreate) return;

    const trimmedTitle = createTitle.trim();
    const trimmedQuote = createQuote.trim();
    if (trimmedQuote.length < 5) {
      setCreateError('Please write at least 5 characters for the thought.');
      return;
    }

    const violations = Array.from(
      new Set([
        ...findInformalAddressingViolations(trimmedTitle),
        ...findInformalAddressingViolations(trimmedQuote),
      ])
    );
    if (violations.length > 0) {
      setCreateError(
        `Please use respectful addressing (Aap/Aapko/Aapki/Aapka/Aapse/Aapke) instead of: ${violations.join(', ')}`
      );
      return;
    }

    setIsSavingCreate(true);
    setCreateError(null);
    try {
      const res = await dailyThoughtsService.createFutureThought({
        dayNumber: createDayNumber,
        title: trimmedTitle,
        quote: trimmedQuote,
      });

      if (res.success && res.data) {
        await loadThoughts();
        setIsCreateOpen(false);
        triggerHeartEffect();
      }
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to schedule thought.');
    } finally {
      setIsSavingCreate(false);
    }
  };

  const scheduledPreviewDate = useMemo(() => {
    try {
      const ymd = addDaysToYMD(journeyStartDate, Math.max(0, createDayNumber - 1));
      return formatYMDLong(ymd);
    } catch {
      return '';
    }
  }, [journeyStartDate, createDayNumber]);

  const unlockedCount = data?.unlockedCount ?? allThoughts.filter((t) => t.isPublished).length;
  const totalDays = data?.totalDays ?? 70;
  const lockedCount = Math.max(0, totalDays - unlockedCount);

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-8 py-6 sm:py-8 space-y-8">
      {/* Top Return Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111111] px-4 py-2 text-xs font-mono text-[#CCCCCC] hover:text-white hover:border-white/25 transition-all"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Home</span>
        </Link>

        <div className="flex items-center gap-2">
          {canEditAsDesh && (
            <button
              type="button"
              onClick={openCreateModal}
              className="clay-btn clay-btn-primary px-3.5 py-1.5 text-xs flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Future Day</span>
            </button>
          )}
          {latestUnlockedDayNumber && (
            <button
              type="button"
              onClick={scrollToLatest}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-mono text-white hover:bg-white/20 transition-all"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Jump to {formatDayNumber(latestUnlockedDayNumber)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Hero Header */}
      <header className="cloud-sanctuary-card relative overflow-hidden rounded-[2rem] p-6 sm:p-10 text-center space-y-4">
        <div
          aria-hidden="true"
          className="animate-cloud-drift pointer-events-none absolute -top-10 left-8 h-36 w-56 rounded-full bg-white/[0.08] blur-3xl"
        />
        <div
          aria-hidden="true"
          className="animate-cloud-float pointer-events-none absolute -bottom-10 right-8 h-36 w-56 rounded-full bg-white/[0.06] blur-3xl"
        />

        <div className="relative z-10 space-y-3">
          <div className="cloud-sanctuary-pill inline-flex items-center gap-2 rounded-full px-4 py-1 text-[11px] font-mono uppercase tracking-[0.2em]">
            <Cloud className="h-3.5 w-3.5" />
            <span>Our Little World · 9:00 AM IST</span>
          </div>

          <h1 className="font-serif text-3xl sm:text-4xl font-light tracking-tight text-[var(--text-primary)]">
            70 Days of Us ❤️
          </h1>

          <p className="mx-auto max-w-xl text-sm sm:text-base font-light text-[var(--text-secondary)] leading-relaxed">
            &ldquo;70 little thoughts, countless feelings, and one person who makes every day special.&rdquo;
          </p>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5 text-xs font-mono">
            <span className="cloud-sanctuary-pill rounded-full px-3.5 py-1">
              {unlockedCount} / {totalDays} Thoughts Unlocked
            </span>
            {lockedCount > 0 && (
              <span className="rounded-full border border-white/10 bg-black/20 px-3.5 py-1 text-[var(--text-muted)]">
                {lockedCount} Upcoming
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Filter & Navigation Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0D0D0F] p-3.5">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3 h-3.5 w-3.5 text-[#777777]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by day (e.g. Day 24), date, or words..."
            className="clay-input w-full h-9 pl-9 pr-3 text-xs text-white placeholder-[#666666]"
          />
        </div>

        <div className="flex items-center gap-2 justify-end">
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === 'latest' ? 'chronological' : 'latest'))
            }
            className="clay-btn clay-btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{sortOrder === 'latest' ? 'Latest First' : 'Day 1 → 70'}</span>
          </button>

          {lockedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowLockedDays((prev) => !prev)}
              className={`clay-pill text-xs ${
                showLockedDays ? 'active' : 'text-[#888888] hover:text-white'
              }`}
            >
              {showLockedDays ? 'Showing Locked' : 'Hide Locked'}
            </button>
          )}
        </div>
      </div>

      {/* Cloud Timeline */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-3xl border border-white/10 bg-[#0F0F12] p-6 space-y-3"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-28 rounded-full" />
                <Skeleton className="h-4 w-32 rounded-full" />
              </div>
              <Skeleton className="h-5 w-full rounded-xl" />
              <Skeleton className="h-5 w-4/5 rounded-xl" />
            </div>
          ))}
        </div>
      ) : visibleThoughts.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#0F0F12] p-10 text-center space-y-3">
          <Cloud className="h-8 w-8 mx-auto text-[#777777]" />
          <p className="font-serif text-lg text-white">No matching daily thoughts found</p>
          <p className="text-xs text-[#777777]">
            Try clearing your search filter to see all unlocked days.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="clay-btn clay-btn-secondary px-4 py-2 text-xs"
          >
            Reset Search
          </button>
        </div>
      ) : (
        <div className="relative space-y-5">
          {/* Subtle vertical cloud thread on larger screens */}
          <div
            aria-hidden="true"
            className="hidden sm:block absolute left-6 top-6 bottom-6 w-px bg-gradient-to-b from-white/25 via-white/10 to-transparent pointer-events-none"
          />

          {visibleThoughts.map((thought, index) => (
            <ThoughtTimelineCard
              key={thought.id || thought.dayNumber}
              thought={thought}
              isLatestUnlocked={thought.dayNumber === latestUnlockedDayNumber}
              canEdit={canEditAsDesh}
              onEdit={() => openEditModal(thought)}
              index={index}
            />
          ))}
        </div>
      )}

      {/* Desh-Only Edit Thought Modal */}
      <Modal
        isOpen={Boolean(editingThought)}
        onClose={() => setEditingThought(null)}
        title={
          editingThought
            ? `Edit ${formatDayNumber(editingThought.dayNumber)}`
            : 'Edit Daily Thought'
        }
        description="Original publishing date & timestamp stay preserved. Please use respectful addressing (Aap / Aapko / Aapki / Aapka)."
      >
        {editingThought && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            {/* Immutable Scheduling Info */}
            <div className="rounded-2xl border border-white/10 bg-[#121214] p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#9999A8]">
              <span>
                {formatDayNumber(editingThought.dayNumber)} · {editingThought.formattedDate}
              </span>
              <span>Published 9:00 AM IST (Immutable)</span>
            </div>

            {editError && (
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{editError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Title (Optional)</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  setEditError(null);
                }}
                placeholder="e.g. Aaj pehli baar doori sach lagi..."
                className="clay-input w-full h-10 px-3 text-xs text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Thought Content</label>
              <textarea
                required
                rows={6}
                value={editQuote}
                onChange={(e) => {
                  setEditQuote(e.target.value);
                  setEditError(null);
                }}
                placeholder="Write with Aap / Aapko / Aapki / Aapka..."
                className="clay-input w-full p-3 text-xs text-white leading-relaxed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingThought(null)}
                className="clay-btn clay-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="clay-btn clay-btn-primary px-5 py-2 text-xs font-medium"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Desh-Only Add Future Thought Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Schedule Future Daily Thought"
        description="Unlocks automatically at 9:00 AM IST on the scheduled day. Please address Ray respectfully (Aap / Aapko / Aapki)."
      >
        <form onSubmit={handleCreateFutureThought} className="space-y-4">
          {createError && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{createError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Day Number</label>
              <input
                type="number"
                min={71}
                required
                value={createDayNumber}
                onChange={(e) => {
                  setCreateDayNumber(Number(e.target.value) || 71);
                  setCreateError(null);
                }}
                className="clay-input w-full h-10 px-3 text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Unlocks On (9:00 AM IST)</label>
              <div className="clay-input w-full h-10 px-3 text-xs text-[#CCCCCC] flex items-center">
                {scheduledPreviewDate || '—'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Title (Optional)</label>
            <input
              type="text"
              value={createTitle}
              onChange={(e) => {
                setCreateTitle(e.target.value);
                setCreateError(null);
              }}
              placeholder="Optional title..."
              className="clay-input w-full h-10 px-3 text-xs text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Thought Content</label>
            <textarea
              required
              rows={5}
              value={createQuote}
              onChange={(e) => {
                setCreateQuote(e.target.value);
                setCreateError(null);
              }}
              placeholder="Write a heartfelt thought using Aap / Aapko / Aapki..."
              className="clay-input w-full p-3 text-xs text-white leading-relaxed"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="clay-btn clay-btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingCreate}
              className="clay-btn clay-btn-primary px-5 py-2 text-xs font-medium"
            >
              {isSavingCreate ? 'Scheduling...' : 'Schedule Thought'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

interface ThoughtTimelineCardProps {
  thought: DailyThought;
  isLatestUnlocked: boolean;
  canEdit: boolean;
  onEdit: () => void;
  index: number;
}

function ThoughtTimelineCard({
  thought,
  isLatestUnlocked,
  canEdit,
  onEdit,
  index,
}: ThoughtTimelineCardProps) {
  const paragraphs = useMemo(() => {
    if (!thought.isPublished || !thought.quote) return [];
    return thought.quote
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [thought.isPublished, thought.quote]);

  if (!thought.isPublished) {
    return (
      <div id={`thought-day-${thought.dayNumber}`} className="sm:pl-14">
        <div className="rounded-3xl border border-white/10 bg-[#0B0B0D]/80 px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 opacity-75">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#888894]">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-mono text-[#CCCCCC]">
                {formatDayNumber(thought.dayNumber)} · {thought.formattedDate}
              </div>
              <p className="text-[11px] font-light text-[#777784]">
                Unlocks at 9:00 AM IST
              </p>
            </div>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-[#777784]">
            Locked ☁️
          </span>
        </div>
      </div>
    );
  }

  return (
    <motion.article
      id={`thought-day-${thought.dayNumber}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.02, 0.3) }}
      className="relative sm:pl-14"
    >
      {/* Timeline Node */}
      <div
        aria-hidden="true"
        className={`hidden sm:flex absolute left-3.5 top-7 h-5 w-5 items-center justify-center rounded-full border ${
          isLatestUnlocked
            ? 'border-white bg-white text-black shadow-[0_0_16px_rgba(255,255,255,0.45)]'
            : 'border-white/25 bg-[#141418] text-rose-300'
        }`}
      >
        <Heart className="h-2.5 w-2.5 fill-current" />
      </div>

      <div
        className={
          isLatestUnlocked
            ? 'cloud-sanctuary-card relative overflow-hidden rounded-[2rem] p-6 sm:p-8 transition-all duration-300 hover:-translate-y-0.5'
            : 'group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#141418]/90 via-[#101014]/95 to-[#0C0C0E] p-5 sm:p-7 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.1)] hover:border-white/20 hover:-translate-y-0.5 transition-all duration-300'
        }
      >
        {isLatestUnlocked && (
          <div
            aria-hidden="true"
            className="animate-cloud-drift pointer-events-none -top-10 -right-10 absolute h-36 w-52 rounded-full bg-white/[0.08] blur-3xl"
          />
        )}

        <div className="relative z-10 space-y-3.5">
          {/* Card Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-mono ${
                  isLatestUnlocked
                    ? 'bg-white text-black font-medium shadow-sm'
                    : 'bg-white/10 text-white border border-white/10'
                }`}
              >
                <Heart
                  className={`h-3 w-3 ${
                    isLatestUnlocked
                      ? 'fill-rose-500 text-rose-500'
                      : 'fill-rose-400/80 text-rose-400/80'
                  }`}
                />
                <span>{formatDayNumber(thought.dayNumber)}</span>
              </span>

              {(isLatestUnlocked || thought.isToday) && (
                <span className="cloud-sanctuary-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider">
                  <Sparkles className="h-2.5 w-2.5" />
                  <span>{thought.isToday ? "Today's Thought" : 'Latest'}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
                <Calendar className="h-3 w-3" />
                <span>{thought.formattedDate}</span>
              </span>

              {canEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  aria-label={`Edit ${formatDayNumber(thought.dayNumber)}`}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-mono text-[var(--text-primary)] hover:bg-white/20 transition-colors"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Edit</span>
                </button>
              )}
            </div>
          </div>

          {/* Optional Title */}
          {thought.title && (
            <h3
              className={
                isLatestUnlocked
                  ? 'font-serif text-xl sm:text-2xl font-medium text-[var(--text-primary)] tracking-tight'
                  : 'font-serif text-lg sm:text-xl font-medium text-white tracking-tight'
              }
            >
              {thought.title}
            </h3>
          )}

          {/* Quote Body */}
          <div className="space-y-3 pt-0.5">
            {paragraphs.map((paragraph, idx) => {
              const isFinalClosingLine =
                paragraphs.length > 1 && idx === paragraphs.length - 1;
              return (
                <p
                  key={idx}
                  className={
                    isFinalClosingLine
                      ? 'font-serif text-base sm:text-lg font-medium text-[var(--text-primary)] leading-relaxed'
                      : isLatestUnlocked
                      ? 'font-serif text-lg sm:text-xl font-light text-[var(--text-primary)] leading-relaxed'
                      : 'font-serif text-base sm:text-lg font-light text-[#E4E4EC] leading-relaxed'
                  }
                >
                  {paragraph}
                </p>
              );
            })}
          </div>

          {/* UpdatedAt Indicator when edited */}
          {thought.isCustomized && thought.updatedAt && (
            <div className="pt-1 text-[10px] font-mono text-[var(--text-muted)]">
              Edited ·{' '}
              {new Date(thought.updatedAt).toLocaleString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
}
