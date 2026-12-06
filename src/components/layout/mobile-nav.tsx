'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { chatService } from '@/services/chat.service';
import { 
  Home, 
  MessageCircle, 
  Camera, 
  Sparkles, 
  Grid, 
  X, 
  Flame, 
  Bookmark, 
  Music, 
  CalendarHeart, 
  Cake, 
  CheckSquare, 
  Compass, 
  MapPin, 
  BookHeart, 
  Mail, 
  History, 
  User, 
  Settings,
  Film,
  Images,
  Cloud,
} from 'lucide-react';
import { MAIN_NAV_ITEMS } from '@/constants/nav';

const iconMap: Record<string, any> = {
  Home,
  MessageCircle,
  Flame,
  Sparkles,
  Camera,
  Images,
  Film,
  Bookmark,
  Music,
  CalendarHeart,
  Cake,
  CheckSquare,
  Compass,
  MapPin,
  BookHeart,
  Mail,
  History,
  User,
  Settings,
  Cloud,
};

export function MobileNav() {
  const pathname = usePathname();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);

  useEffect(() => {
    chatService.fetchUnreadCount();
    const unsub = chatService.subscribeUnread((count) => {
      setUnreadChatCount(count);
    });
    return unsub;
  }, []);

  interface PrimaryTab {
    title: string;
    href: string;
    icon: any;
    badge?: string | number;
    onClick?: () => void;
  }

  const primaryTabs: PrimaryTab[] = [
    { title: 'Home', href: '/dashboard', icon: Home },
    { 
      title: 'Chat', 
      href: '/chat', 
      icon: MessageCircle,
      badge: unreadChatCount > 0 ? unreadChatCount : undefined 
    },
    { title: 'Reels', href: '/reels', icon: Film },
    { title: 'Stories', href: '/stories', icon: Sparkles },
    { title: 'More', href: '#more', icon: Grid, onClick: () => setIsMoreOpen(true) },
  ];

  return (
    <>
      {/* Fixed Bottom Nav Bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-[#0A0A0A]/95 backdrop-blur-xl border-t border-white/10 px-1.5 sm:px-3 py-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center justify-around">
          {primaryTabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isMoreTab = tab.href === '#more';
            const isActive = !isMoreTab && (pathname === tab.href || (tab.href !== '/dashboard' && pathname.startsWith(tab.href)));

            if (isMoreTab) {
              return (
                <button
                  key={idx}
                  onClick={tab.onClick}
                  aria-label="Open More modules"
                  className="flex flex-col items-center gap-0.5 sm:gap-1 py-1 px-1 sm:px-3 text-[#777777] hover:text-white transition-colors"
                >
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  <span className="text-[9px] sm:text-[10px] font-normal tracking-wide">More</span>
                </button>
              );
            }

            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`relative flex flex-col items-center gap-0.5 sm:gap-1 py-1 px-1 sm:px-3 transition-all ${
                  isActive ? 'text-white font-medium scale-105' : 'text-[#777777] hover:text-[#AAAAAA]'
                }`}
              >
                <div className="relative">
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  {tab.badge && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center ring-2 ring-[#0A0A0A]">
                      {typeof tab.badge === 'number' && tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[9px] sm:text-[10px] font-normal tracking-wide">{tab.title}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* "More" Sheet Overlay for Mobile */}
      <AnimatePresence>
        {isMoreOpen && (
          <div className="fixed inset-0 z-50 md:hidden overflow-hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMoreOpen(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-md"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 280 }}
              className="absolute inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl bg-[#0D0D0D] border-t border-white/10 p-5 sm:p-6 overflow-y-auto z-10 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <h3 className="font-serif text-lg text-white">All Our Modules</h3>
                <button
                  onClick={() => setIsMoreOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1A1A1A] text-[#777777] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-4 pb-12">
                {MAIN_NAV_ITEMS.map(item => {
                  const Icon = iconMap[item.iconName] || Home;
                  const isActive = pathname === item.href;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setIsMoreOpen(false)}
                      className={`flex flex-col items-center justify-center p-4 rounded-2xl border text-center transition-all ${
                        isActive
                          ? 'bg-white text-black border-white shadow-lg'
                          : 'bg-[#141414] border-white/5 text-[#AAAAAA] hover:text-white hover:border-white/15'
                      }`}
                    >
                      <Icon className={`h-6 w-6 mb-2 ${isActive ? 'text-black' : 'text-white'}`} />
                      <span className="text-xs font-medium">{item.title}</span>
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
