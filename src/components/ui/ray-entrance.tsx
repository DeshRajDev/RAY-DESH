'use client';

import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { GrainDissolve } from '@/components/ui/grain-dissolve';

interface RayEntranceProps {
  portraitSrc?: string;
  onComplete: () => void;
}

const ENTRANCE_DURATION_MS = 4000;

export function RayEntrance({ portraitSrc, onComplete }: RayEntranceProps) {
  const completedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('ray_intro_shown', 'true');
      }
      onComplete();
    }, ENTRANCE_DURATION_MS);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activePortrait = portraitSrc || '/icons/ray-desh-img.jpeg';

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.65, ease: 'easeInOut' }}
      className="fixed inset-0 z-[100] flex h-dvh w-screen items-center justify-center bg-[#050505] p-6 sm:p-8 overflow-hidden select-none"
    >
      <div className="relative w-[74vw] max-w-[290px] sm:w-full sm:max-w-md aspect-[3/4] max-h-[62dvh] sm:max-h-[78dvh] mx-auto rounded-2xl overflow-hidden">
        <GrainDissolve
          src={activePortrait}
          alt="Ray"
          color="#f3efe8"
          mode="mono"
          density={1.1}
          force={1}
          focus={[0.5, 0.45]}
        />
      </div>
    </motion.div>
  );
}
