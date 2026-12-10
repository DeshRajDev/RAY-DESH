'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { authService } from '@/services/auth.service';

export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    const hasToken =
      typeof window !== 'undefined' &&
      Boolean(
        localStorage.getItem('couple_auth_token') ||
          localStorage.getItem('auth_token')
      );

    if (hasToken || authService.isAuthenticated()) {
      router.replace('/dashboard');
    } else {
      router.replace('/login');
    }
  }, [router]);

  return (
    <div className="flex h-screen h-dvh w-full items-center justify-center bg-[#050505] text-[#E5E5E5] p-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#151515] border border-white/10 shadow-lg">
          <Lock className="h-5 w-5 text-white animate-pulse" />
        </div>
        <p className="font-mono text-xs text-[#777777] uppercase tracking-widest">
          OPENING RAY...
        </p>
      </div>
    </div>
  );
}
