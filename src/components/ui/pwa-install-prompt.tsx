'use client';

import React, { useState, useEffect } from 'react';
import { Download, X, Share, PlusSquare, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const APP_VERSION = '2.1.0';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    // 1. Detect standalone PWA mode
    const checkStandalone = () => {
      const isStandaloneMode =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsStandalone(Boolean(isStandaloneMode));
    };
    checkStandalone();

    // 2. Detect iOS
    const ua = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(ua);
    setIsIOS(isIOSDevice);

    // 3. Listen for Android/Desktop install prompt
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      // Don't show immediately if user already dismissed in this session
      const dismissed = sessionStorage.getItem('pwa_install_dismissed');
      if (!dismissed) {
        setShowPrompt(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // 4. Register Service Worker + server version check so older installs always see Update Now
    let updateInterval: ReturnType<typeof setInterval> | null = null;
    let handleVisibilityUpdate: (() => void) | null = null;
    let swRegistration: ServiceWorkerRegistration | null = null;

    const checkServerVersion = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.version && data.version !== APP_VERSION) {
          setUpdateAvailable(true);
        }
      } catch {
        // Offline or unreachable — ignore silently
      }
    };

    if (process.env.NODE_ENV !== 'development') {
      void checkServerVersion();
    }

    if ('serviceWorker' in navigator && process.env.NODE_ENV !== 'development') {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          swRegistration = reg;
          reg.update().catch(() => {});

          if (reg.waiting) {
            setWaitingWorker(reg.waiting);
            setUpdateAvailable(true);
          }

          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (newWorker) {
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  setWaitingWorker(newWorker);
                  setUpdateAvailable(true);
                }
              });
            }
          });

          handleVisibilityUpdate = () => {
            if (document.visibilityState === 'visible') {
              swRegistration?.update().catch(() => {});
              void checkServerVersion();
            }
          };
          document.addEventListener('visibilitychange', handleVisibilityUpdate);
          updateInterval = setInterval(() => {
            swRegistration?.update().catch(() => {});
            void checkServerVersion();
          }, 5 * 60 * 1000);
        })
        .catch((err) => {
          console.warn('[PWA] ServiceWorker registration failed:', err);
        });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      if (handleVisibilityUpdate) {
        document.removeEventListener('visibilitychange', handleVisibilityUpdate);
      }
      if (updateInterval) {
        clearInterval(updateInterval);
      }
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setShowPrompt(false);
      }
      setDeferredPrompt(null);
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    sessionStorage.setItem('pwa_install_dismissed', 'true');
  };

  const handleUpdateApp = async () => {
    setIsUpdating(true);

    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => {});
        const waiting = waitingWorker || reg?.waiting;
        if (waiting) {
          let reloaded = false;
          const triggerReload = () => {
            if (reloaded) return;
            reloaded = true;
            window.location.reload();
          };
          navigator.serviceWorker.addEventListener('controllerchange', triggerReload, { once: true });
          waiting.postMessage({ type: 'SKIP_WAITING' });
          setTimeout(triggerReload, 1500);
          return;
        }
      }
    } catch {
      // Fallback to direct reload
    }

    window.location.reload();
  };

  if (isStandalone && !updateAvailable) {
    return null;
  }

  return (
    <>
      {/* Centered Update Available Modal */}
      <AnimatePresence>
        {updateAvailable && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 16 }}
              className="w-full max-w-sm rounded-3xl border border-white/20 bg-[#0E0E0E] p-6 shadow-[0_25px_70px_rgba(0,0,0,0.95),inset_0_1px_1px_rgba(255,255,255,0.15)] text-center space-y-4"
            >
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-[#181818] border border-white/15 shadow-lg">
                <img
                  src="/icons/app-icon-web.png?v=2"
                  alt="Ray"
                  className="h-12 w-12 object-contain"
                />
              </div>

              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Update Ready
                </div>
                <h3 className="font-serif text-xl font-light text-white">
                  New Version Available
                </h3>
                <p className="text-xs text-[#888888] leading-relaxed">
                  A fresh update with the latest fixes, features, and app icon is ready to install.
                </p>
              </div>

              <button
                type="button"
                onClick={handleUpdateApp}
                disabled={isUpdating}
                className="clay-btn clay-btn-primary w-full py-3 text-xs font-medium flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all"
              >
                <Download className="h-4 w-4" />
                <span>{isUpdating ? 'Updating...' : 'Update Now'}</span>
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Install Prompt Toast */}
      <AnimatePresence>
        {showPrompt && !isStandalone && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-20 md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-96 z-50 rounded-3xl border border-white/15 bg-[#0D0D0D]/95 backdrop-blur-2xl p-4 shadow-[0_20px_50px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.15)] space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-b from-[#252525] to-[#121212] border border-white/15 shadow-inner">
                  <img
                    src="/icons/app-icon-web.png"
                    alt="Ray"
                    className="h-8 w-8 object-contain"
                  />
                </div>
                <div>
                  <h4 className="font-serif text-xs font-normal text-white">Install Ray</h4>
                  <p className="text-[11px] text-[#777777] font-light">
                    Add to your home screen for quick, offline-ready couple access.
                  </p>
                </div>
              </div>

              <button
                onClick={handleDismiss}
                className="text-[#666666] hover:text-white p-1 rounded-lg"
                aria-label="Dismiss"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={handleInstallClick}
                className="clay-btn clay-btn-primary flex-1 py-2 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Install App</span>
              </button>
              <button
                onClick={handleDismiss}
                className="clay-btn clay-btn-secondary px-3 py-2 text-xs text-[#888888]"
              >
                Later
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* iOS Instructions Modal */}
      <AnimatePresence>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowIOSGuide(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-[#0F0F0F] p-6 shadow-2xl z-10 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Download className="h-4 w-4 text-white" />
                  <h3 className="font-serif text-sm text-white">Install on iPhone / iPad</h3>
                </div>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg p-1 text-[#777777] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs text-[#AAAAAA] leading-relaxed">
                <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/5">
                  <Share className="h-5 w-5 text-white shrink-0" />
                  <span>1. Tap the <strong>Share</strong> button in Safari toolbar.</span>
                </div>
                <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/5">
                  <PlusSquare className="h-5 w-5 text-white shrink-0" />
                  <span>2. Scroll down and choose <strong>Add to Home Screen</strong>.</span>
                </div>
              </div>

              <button
                onClick={() => setShowIOSGuide(false)}
                className="clay-btn clay-btn-primary w-full py-2.5 text-xs font-medium"
              >
                Got It
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
