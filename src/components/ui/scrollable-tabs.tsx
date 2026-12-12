'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronRight } from 'lucide-react';

interface ScrollableTabsProps {
  children: React.ReactNode;
  className?: string;
}

export function ScrollableTabs({ children, className = '' }: ScrollableTabsProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 8);
  }, []);

  useEffect(() => {
    checkScroll();
    const el = scrollRef.current;
    if (!el) return;

    const ro = new ResizeObserver(checkScroll);
    ro.observe(el);
    window.addEventListener('resize', checkScroll);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', checkScroll);
    };
  }, [checkScroll]);

  return (
    <div className={className}>
      <div className="border-b border-white/10 pb-3">
        <div
          ref={scrollRef}
          onScroll={checkScroll}
          className="flex flex-nowrap items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {children}
        </div>
      </div>

      {canScrollRight && (
        <div className="flex justify-end pt-1.5">
          <button
            type="button"
            onClick={() => scrollRef.current?.scrollBy({ left: 140, behavior: 'smooth' })}
            aria-label="Scroll tabs right"
            className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[10px] font-mono text-[#AAAAAA] hover:text-white transition-colors"
          >
            <span>More</span>
            <ChevronRight className="h-3 w-3 animate-pulse" />
          </button>
        </div>
      )}
    </div>
  );
}
