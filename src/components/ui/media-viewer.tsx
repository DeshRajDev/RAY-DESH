'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Heart, ZoomIn, ZoomOut, Calendar, MapPin } from 'lucide-react';
import { useApp } from '@/stores/app-context';

function isVideoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i.test(lower) ||
    lower.includes('/video/upload/')
  );
}

export function MediaViewer() {
  const { activeMedia, closeMediaViewer, triggerHeartEffect } = useApp();

  if (!activeMedia || !activeMedia.isOpen || !activeMedia.urls || activeMedia.urls.length === 0) {
    return null;
  }

  return (
    <MediaViewerInner
      key={`${activeMedia.urls.join('|')}-${activeMedia.currentIndex || 0}`}
      activeMedia={activeMedia}
      closeMediaViewer={closeMediaViewer}
      triggerHeartEffect={triggerHeartEffect}
    />
  );
}

function MediaViewerInner({
  activeMedia,
  closeMediaViewer,
  triggerHeartEffect,
}: {
  activeMedia: NonNullable<ReturnType<typeof useApp>['activeMedia']>;
  closeMediaViewer: () => void;
  triggerHeartEffect: (x?: number, y?: number) => void;
}) {
  const [zoomLevel, setZoomLevel] = useState(1);
  const [currentIndex, setCurrentIndex] = useState(() => activeMedia.currentIndex || 0);

  const urls = activeMedia.urls ?? [];
  const totalUrls = urls.length;

  const handleNext = useCallback(() => {
    if (totalUrls <= 1) return;
    setZoomLevel(1);
    setCurrentIndex((prev) => (prev + 1) % totalUrls);
  }, [totalUrls]);

  const handlePrev = useCallback(() => {
    if (totalUrls <= 1) return;
    setZoomLevel(1);
    setCurrentIndex((prev) => (prev - 1 + totalUrls) % totalUrls);
  }, [totalUrls]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!activeMedia?.isOpen) return;
      if (e.key === 'Escape') closeMediaViewer();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeMedia?.isOpen, closeMediaViewer, handleNext, handlePrev]);

  if (!activeMedia || totalUrls === 0) return null;

  const safeIndex = Math.min(currentIndex, totalUrls - 1);
  const currentUrl = urls[safeIndex] || urls[0];
  const currentIsVideo = isVideoUrl(currentUrl);

  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.3, 2.5));
  const handleZoomOut = () => setZoomLevel((prev) => Math.max(prev - 0.3, 1));

  return (
    <AnimatePresence>
      {activeMedia.isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-xl select-none"
        >
          {/* Sticky Top Control Bar */}
          <div className="shrink-0 flex h-14 sm:h-16 items-center justify-between gap-3 px-4 sm:px-6 border-b border-white/10 bg-black/90 z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-serif text-sm tracking-wide text-white truncate">
                {activeMedia.title || 'Private Vault Item'}
              </span>
              {totalUrls > 1 && (
                <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-mono text-[#AAAAAA]">
                  {safeIndex + 1} / {totalUrls}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!currentIsVideo && (
                <>
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] border border-white/10 text-[#AAAAAA] hover:text-white"
                    title="Zoom In"
                    aria-label="Zoom In"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] border border-white/10 text-[#AAAAAA] hover:text-white"
                    title="Zoom Out"
                    aria-label="Zoom Out"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={(e) => {
                  triggerHeartEffect(e.clientX, e.clientY);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] border border-white/10 text-[#AAAAAA] hover:text-white"
                title="Favorite"
                aria-label="Send Heart"
              >
                <Heart className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closeMediaViewer}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#222222] border border-white/15 text-white hover:bg-white hover:text-black transition-colors"
                title="Close"
                aria-label="Close Media Viewer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body (Media + Full Details) */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div className="min-h-full flex flex-col items-center justify-between gap-6 p-4 sm:p-8">
              {/* Media Viewport */}
              <div className="relative w-full flex-1 flex items-center justify-center min-h-[240px]">
                {totalUrls > 1 && (
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous media"
                    className="absolute left-1 sm:left-4 z-30 flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-black/70 border border-white/20 text-white hover:bg-white hover:text-black transition-all"
                  >
                    <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
                  </button>
                )}

                <div className="max-w-full overflow-auto flex items-center justify-center">
                  {currentIsVideo ? (
                    <video
                      key={currentUrl}
                      src={currentUrl}
                      controls
                      playsInline
                      className="max-h-[68vh] max-w-[90vw] rounded-2xl shadow-2xl border border-white/10 bg-black"
                    />
                  ) : (
                    <motion.div
                      key={currentUrl}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: zoomLevel }}
                      transition={{ duration: 0.2 }}
                      className="relative flex items-center justify-center origin-center"
                    >
                      <img
                        src={currentUrl}
                        alt={activeMedia.title || 'Memory item'}
                        className="max-h-[65vh] sm:max-h-[70vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl border border-white/10"
                      />
                    </motion.div>
                  )}
                </div>

                {totalUrls > 1 && (
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next media"
                    className="absolute right-1 sm:right-4 z-30 flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-black/70 border border-white/20 text-white hover:bg-white hover:text-black transition-all"
                  >
                    <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
                  </button>
                )}
              </div>

              {/* Scrollable Details Card */}
              {(activeMedia.title || activeMedia.description || activeMedia.location || activeMedia.date || activeMedia.captions?.[safeIndex]) && (
                <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#0A0A0A] p-4 sm:p-6 text-center space-y-2.5 select-text shrink-0">
                  {activeMedia.captions?.[safeIndex] && (
                    <p className="text-xs font-mono text-[#CCCCCC] bg-white/5 border border-white/10 rounded-xl px-3 py-1.5 inline-block">
                      {activeMedia.captions[safeIndex]}
                    </p>
                  )}
                  {activeMedia.title && (
                    <h3 className="font-serif text-lg sm:text-xl text-white font-normal">
                      {activeMedia.title}
                    </h3>
                  )}
                  {activeMedia.description && (
                    <p className="text-xs sm:text-sm font-light text-[#E5E5E5] leading-relaxed whitespace-pre-wrap">
                      {activeMedia.description}
                    </p>
                  )}
                  {(activeMedia.location || activeMedia.date) && (
                    <div className="pt-1 flex flex-wrap items-center justify-center gap-4 text-xs font-mono text-[#888888]">
                      {activeMedia.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>{activeMedia.location}</span>
                        </span>
                      )}
                      {activeMedia.date && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3 shrink-0" />
                          <span>{activeMedia.date}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
