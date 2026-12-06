'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Clock, Heart, Sparkles } from 'lucide-react';
import { dailyThoughtsService } from '@/services/dailyThoughts.service';
import { DailyThoughtsCollectionResponse } from '@/types';

export function DailyThoughtCloudCard() {
  const [payload, setPayload] = useState<DailyThoughtsCollectionResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadTodayThought = useCallback(async () => {
    try {
      const res = await dailyThoughtsService.getTodayThought();
      if (res.success && res.data) {
        setPayload(res.data);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTodayThought();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void loadTodayThought();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [loadTodayThought]);

  // Auto-refresh right after the next 9:00 AM IST unlock
  useEffect(() => {
    if (!payload?.nextUnlockAt) return;
    const delay = new Date(payload.nextUnlockAt).getTime() - Date.now() + 1500;
    if (delay <= 0 || delay > 24 * 60 * 60 * 1000) return;

    const unlockTimer = setTimeout(() => {
      void loadTodayThought();
    }, delay);

    return () => clearTimeout(unlockTimer);
  }, [payload?.nextUnlockAt, loadTodayThought]);

  const thought = payload?.thought ?? null;
  const displayDay = thought?.dayNumber ?? Math.max(1, payload?.currentDayNumber || 70);
  const isWaiting = Boolean(payload?.isWaitingForMorningUnlock && !thought);

  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-20 flex justify-center -mb-5 px-4"
    >
      <Link
        href="/daily-thoughts"
        aria-label={`Open #${displayDay} Day Daily Thought`}
        className="cloud-reminder-shape animate-cloud-float group relative inline-flex items-center justify-center pt-2 cursor-pointer select-none focus:outline-none"
      >
        {/* Fluffy Cloud Top Puffs */}
        <span
          aria-hidden="true"
          className="cloud-reminder-puff pointer-events-none absolute top-0 left-5 h-7 w-8 rounded-full transition-transform duration-300 group-hover:scale-105"
        />
        <span
          aria-hidden="true"
          className="cloud-reminder-puff pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 h-9 w-12 rounded-full transition-transform duration-300 group-hover:scale-105"
        />
        <span
          aria-hidden="true"
          className="cloud-reminder-puff pointer-events-none absolute top-0 right-5 h-7 w-8 rounded-full transition-transform duration-300 group-hover:scale-105"
        />

        {/* Cloud Pill Body */}
        <span className="cloud-reminder-body relative z-10 inline-flex items-center gap-2 sm:gap-2.5 rounded-full px-4 sm:px-5 py-2 text-xs font-medium transition-transform duration-300 group-hover:-translate-y-0.5">
          {isLoading ? (
            <span className="inline-flex items-center gap-2 font-mono text-[11px] text-[#4B5563]">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#111318]" />
              <span>Loading thought...</span>
            </span>
          ) : isWaiting ? (
            <>
              <Clock className="h-3.5 w-3.5 text-[#374151] shrink-0" />
              <span className="font-mono font-semibold tracking-tight text-[#111318]">
                #{displayDay} Day
              </span>
              <span className="text-[#9CA3AF]">•</span>
              <span className="text-[11px] text-[#4B5563]">Unlocks 9 AM</span>
              <ArrowRight className="h-3 w-3 text-[#374151] transition-transform group-hover:translate-x-0.5" />
            </>
          ) : (
            <>
              <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500 shrink-0" />
              <span className="font-mono font-semibold tracking-tight text-[#111318]">
                #{displayDay} Day
              </span>
              <span className="text-[#9CA3AF]">•</span>
              <span className="text-[11px] sm:text-xs font-serif text-[#27272A]">
                A little thought for you
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[#111318] transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </span>
      </Link>
    </motion.div>
  );
}
