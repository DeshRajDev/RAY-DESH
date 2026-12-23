'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Calendar, Clock, Moon, Sparkles, Sun, X } from 'lucide-react';
import { wishesService, WishItem, WishScheduleType } from '@/services/wishes.service';
import { Skeleton } from '@/components/ui/skeleton';

type FilterTab = 'all' | WishScheduleType;

function formatWishDateIST(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(utc);
}

export default function WishesPage() {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [wishes, setWishes] = useState<WishItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWishes = useCallback(
    async (targetFilter: FilterTab, targetDate: string, targetPage: number, append: boolean) => {
      if (append) setIsLoadingMore(true);
      else setIsLoading(true);
      setError(null);

      const res = await wishesService.getWishes({
        scheduleType: targetFilter,
        date: targetDate || undefined,
        page: targetPage,
        limit: 20,
      });

      if (res.success && res.data) {
        const data = res.data;
        setWishes((prev) => (append ? [...prev, ...data.wishes] : data.wishes));
        setHasMore(data.hasMore);
        setTotal(data.total);
        setPage(data.page);
      } else {
        setError(res.message || 'Could not load wishes.');
      }

      setIsLoading(false);
      setIsLoadingMore(false);
    },
    []
  );

  useEffect(() => {
    void loadWishes(filter, selectedDate, 1, false);
  }, [filter, selectedDate, loadWishes]);

  const handleFilterChange = (next: FilterTab) => {
    if (next === filter) return;
    setFilter(next);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-24">
      {/* Top Image Banner Section */}
      <div className="preserve-dark relative overflow-hidden border border-white/15 bg-black shadow-2xl h-44 sm:h-56 p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/Wishes/Rays-wish.png')" }}
        />

        {/* Top Bar (Floating Pills) */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 backdrop-blur-md px-3 py-1.5 text-xs font-mono text-white hover:bg-black/80 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Title, Description & Filters Section (Directly Under Top Image Section) */}
      <div className="w-full rounded-3xl p-4 sm:p-6 shadow-xl">
          <div className="space-y-1">
            <h1 className="font-serif text-2xl sm:text-3xl font-light text-white tracking-tight">
              Our Wishes 🧿
            </h1>
            <p className="text-xs sm:text-sm text-white/80 font-light">
              11:11 wishes from Desh to Ray
            </p>
          </div>

          {/* Single-Line Icon-Only Day/Night Toggle + Date Filter */}
          <div className="mt-4 flex items-center justify-between gap-2 flex-nowrap">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="All wishes"
                title="All wishes"
                onClick={() => handleFilterChange('all')}
                className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all ${
                  filter === 'all'
                    ? 'bg-white text-black border-white shadow-sm'
                    : 'bg-white/10 text-white/85 border-white/20 hover:text-white hover:border-white/40'
                }`}
              >
                <Sparkles className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Day wishes (11:11 AM)"
                title="Day wishes (11:11 AM)"
                onClick={() => handleFilterChange('morning')}
                className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all ${
                  filter === 'morning'
                    ? 'bg-white text-black border-white shadow-sm'
                    : 'bg-white/10 text-white/85 border-white/20 hover:text-white hover:border-white/40'
                }`}
              >
                <Sun className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Night wishes (11:11 PM)"
                title="Night wishes (11:11 PM)"
                onClick={() => handleFilterChange('night')}
                className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all ${
                  filter === 'night'
                    ? 'bg-white text-black border-white shadow-sm'
                    : 'bg-white/10 text-white/85 border-white/20 hover:text-white hover:border-white/40'
                }`}
              >
                <Moon className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              <div className="relative flex items-center">
                <input
                  type="date"
                  aria-label="Filter wishes by date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="h-9 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-mono text-white focus:border-white/50 focus:outline-none [color-scheme:dark] max-w-[145px] sm:max-w-none"
                />
              </div>
              {selectedDate && (
                <button
                  type="button"
                  aria-label="Clear date filter"
                  title="Clear date filter"
                  onClick={() => setSelectedDate('')}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/85 hover:text-white hover:border-white/40 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
      </div>

      {/* Feed */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="rounded-3xl border border-white/10 bg-[#0D0D0D] p-6 space-y-3">
              <Skeleton className="h-4 w-44 bg-white/10" />
              <Skeleton className="h-24 w-full bg-white/10" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-red-500/30 bg-red-950/20 p-6 text-center space-y-3">
          <p className="text-sm text-red-200">{error}</p>
          <button
            type="button"
            onClick={() => void loadWishes(filter, selectedDate, 1, false)}
            className="rounded-full bg-white px-4 py-2 text-xs font-medium text-black"
          >
            Retry
          </button>
        </div>
      ) : wishes.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#0D0D0D] p-10 text-center space-y-2">
          <p className="font-serif text-xl text-white">No wishes found</p>
          <p className="text-xs text-[#888888]">
            {selectedDate
              ? 'No wishes recorded for the selected date and filter.'
              : 'Wishes appear automatically every day at 11:11 AM and 11:11 PM IST.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {wishes.map((wish) => (
            <article
              key={wish.id}
              className="rounded-3xl border border-white/12 bg-[#0B0B0B] overflow-hidden"
            >
              {/* Date & Time Header Only */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 sm:px-6 border-b border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-mono text-[#CCCCCC]">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-[#888888]" />
                  <span>{formatWishDateIST(wish.date)}</span>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-mono text-[#AAAAAA]">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#888888]" />
                  <span>{wish.scheduledTime} IST</span>
                </div>
              </div>

              {/* Exact Wish Text */}
              <div className="px-5 py-5 sm:px-6 sm:py-6">
                <p className="whitespace-pre-wrap break-words font-sans text-sm sm:text-[15px] leading-relaxed text-[#F0F0F0]">
                  {wish.content}
                </p>
              </div>
            </article>
          ))}

          {hasMore && (
            <div className="pt-2 flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void loadWishes(filter, selectedDate, page + 1, true)}
                className="rounded-full border border-white/20 bg-white/10 px-6 py-2.5 text-xs font-medium text-white hover:bg-white hover:text-black transition-all disabled:opacity-50"
              >
                {isLoadingMore ? 'Loading older wishes...' : `Load older wishes (${wishes.length} of ${total})`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
