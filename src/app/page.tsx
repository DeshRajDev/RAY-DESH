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

  return <div className="h-screen h-dvh w-full bg-[#050505]" />;
}
