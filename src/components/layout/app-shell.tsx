'use client';

import { useState, useEffect, useSyncExternalStore } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Sidebar } from './sidebar';
import { MobileNav } from './mobile-nav';
import { Header } from './header';
import { MiniPlayer } from '@/components/ui/mini-player';
import { NotificationDrawer } from '@/components/ui/notification-drawer';
import { CommandPalette } from '@/components/ui/command-palette';
import { MediaViewer } from '@/components/ui/media-viewer';
import { BirthdayCelebration } from '@/components/ui/birthday-celebration';
import { RayEntrance } from '@/components/ui/ray-entrance';
import { BirthdayEntrance } from '@/components/birthday/BirthdayEntrance';
import { calculateLocalISTBirthdayStatus, fetchAuthoritativeBirthdayStatus, watchForMidnightTransition } from '@/lib/birthday-ist';
import { NotificationPermissionPrompt } from '@/components/ui/notification-permission-prompt';
import { GrainDissolve } from '@/components/ui/grain-dissolve';
import { useApp } from '@/stores/app-context';
import { chatService } from '@/services/chat.service';
import { Heart, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AnimatePresence } from 'framer-motion';

const emptySubscribe = () => () => {};

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, floatingHearts, user, partner, theme } = useApp();

  const hasMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [entranceDismissed, setEntranceDismissed] = useState(false);
  const [birthdayEntranceDismissed, setBirthdayEntranceDismissed] = useState(false);
  const [birthdayActiveFromServer, setBirthdayActiveFromServer] = useState(false);

  const showBirthdayEntrance =
    hasMounted &&
    !birthdayEntranceDismissed &&
    (birthdayActiveFromServer || calculateLocalISTBirthdayStatus().isBirthdayActive) &&
    sessionStorage.getItem('ray_birthday_entrance_shown_2026') !== 'true';

  const showEntrance =
    hasMounted &&
    !entranceDismissed &&
    !showBirthdayEntrance &&
    sessionStorage.getItem('ray_intro_shown') !== 'true';

  // Watch for authoritative birthday status and midnight IST transition
  useEffect(() => {
    fetchAuthoritativeBirthdayStatus().then(status => {
      if (status.isBirthdayActive) {
        setBirthdayActiveFromServer(true);
      }
    });

    const unwatch = watchForMidnightTransition(() => {
      setBirthdayActiveFromServer(true);
      setBirthdayEntranceDismissed(false);
      router.push('/birthday');
    });

    return () => unwatch();
  }, [router]);

  const isChat = pathname === '/chat';
  const isReels = pathname === '/reels';
  const isHome = pathname === '/dashboard';

  // Keep Socket.IO connected globally while authenticated for real-time chat, presence & notifications
  useEffect(() => {
    if (!hasMounted || !isAuthenticated || !user?.id) return;
    chatService.initSocket(user, partner);
  }, [hasMounted, isAuthenticated, user, partner]);

  useEffect(() => {
    if (!hasMounted) return;
    const token = localStorage.getItem('couple_auth_token') || localStorage.getItem('auth_token');
    if (!isAuthenticated && !token) {
      router.replace('/login');
    }
  }, [hasMounted, isAuthenticated, router]);

  const hasLocalToken =
    hasMounted &&
    Boolean(localStorage.getItem('couple_auth_token') || localStorage.getItem('auth_token'));

  if (!hasMounted || (!isAuthenticated && !hasLocalToken)) {
    return <div className="h-screen h-dvh w-full bg-[var(--bg-primary)]" />;
  }

  return (
    <>
      {/* 1. Standard App Entrance (Only on regular days) */}
      <AnimatePresence>
        {showEntrance && (
          <RayEntrance
            portraitSrc="/icons/ray-desh-img.jpeg"
            onComplete={() => setEntranceDismissed(true)}
          />
        )}
      </AnimatePresence>

      {/* 2. Birthday Entrance Surprise (Activates at midnight IST on Nov 1, 2026) */}
      <AnimatePresence>
        {showBirthdayEntrance && (
          <BirthdayEntrance
            celebrantName={partner?.name === 'Desh' ? user?.name || 'Ray' : partner?.name || 'Ray'}
            celebrantPhoto={partner?.name === 'Desh' ? user?.avatar : partner?.avatar}
            onEnter={() => {
              if (typeof window !== 'undefined') {
                sessionStorage.setItem('ray_birthday_entrance_shown_2026', 'true');
              }
              setBirthdayEntranceDismissed(true);
              router.push('/birthday');
            }}
          />
        )}
      </AnimatePresence>

      {!showEntrance && !showBirthdayEntrance && (
        <div className="flex h-screen h-dvh w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)] select-none antialiased">
      {/* Left Desktop Sidebar */}
      <Sidebar />

      {/* Main View Area */}
      <div className="relative flex flex-1 flex-col overflow-hidden min-w-0">
        {/* Grained Portrait Background: all screens on Home, big screens (md+) on all other sections */}
        {!isReels && (
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-0 z-0 items-center justify-center overflow-hidden opacity-35',
              isHome ? 'flex' : 'hidden md:flex'
            )}
          >
            <div className="relative w-[90vw] max-w-[380px] sm:max-w-lg aspect-[3/4] max-h-[76dvh] sm:max-h-[84dvh] mx-auto">
              <GrainDissolve
                src="/icons/ray-desh-img.jpeg"
                alt="Ray & Desh background portrait"
                color={theme === 'light' ? '#1e293b' : '#f3efe8'}
                mode="mono"
                density={0.85}
                force={0}
                focus={[0.5, 0.45]}
              />
              <div
                className="absolute inset-0"
                style={{
                  background: 'radial-gradient(circle at center, transparent 35%, var(--bg-primary) 95%)',
                }}
              />
            </div>
          </div>
        )}

        <div className="relative z-10 flex flex-1 flex-col overflow-hidden min-w-0">
          {!isReels && <Header />}

          <main
            className={cn(
              'flex-1 min-h-0 w-full',
              isReels
                ? 'preserve-dark overflow-hidden flex flex-col p-0 h-full w-full bg-black'
                : isChat
                ? 'overflow-hidden flex flex-col pb-16 md:pb-0'
                : 'overflow-y-auto pb-24 md:pb-12'
            )}
          >
            {children}
          </main>

          {/* Persistent Mini Music Player */}
          <MiniPlayer />

          {/* Mobile Navigation */}
          <MobileNav />
        </div>
      </div>

      {/* Floating Interactive Hearts Overlay */}
      {floatingHearts.map(heart => (
        <div
          key={heart.id}
          style={{ left: `${heart.x}px`, top: `${heart.y}px` }}
          className="pointer-events-none fixed z-50 animate-float-heart"
        >
          <Heart className="h-6 w-6 fill-white text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
        </div>
      ))}

      {/* Overlays & Modals */}
      <NotificationDrawer />
      <CommandPalette />
      <MediaViewer />
      <BirthdayCelebration />
      <NotificationPermissionPrompt />
    </div>
      )}
    </>
  );
}
