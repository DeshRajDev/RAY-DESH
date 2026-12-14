'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Send, 
  Smile, 
  Paperclip, 
  Image as ImageIcon, 
  Mic, 
  Pin, 
  Check, 
  CheckCheck, 
  Heart, 
  Reply, 
  Trash2, 
  X, 
  Search, 
  Play, 
  Pause, 
  Sparkles,
  Info,
  Palette,
  Upload,
  Download,
  AlertCircle,
  Loader2,
  Camera,
  Wifi,
  WifiOff
} from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { useRouter } from 'next/navigation';
import { Message, MessageAttachment } from '@/types';
import { chatService, ChatWallpaper, UserPresence } from '@/services/chat.service';
import { ApiClient } from '@/services/api/client';
import { compressImage } from '@/lib/media-compress';
import { EmojiPicker } from '@/components/ui/emoji-picker';
import { formatDate, formatTime } from '@/lib/date-utils';
import { isCurrentUser, isUserMatch } from '@/lib/identity';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/ui/user-avatar';

const POPULAR_REACTIONS = ['❤️', '😂', '🥹', '😘', '😍', '😢', '🔥', '👍', '🎉'];

const WALLPAPER_PRESETS: { id: string; name: string; url: string; preview: string }[] = [
  {
    id: 'obsidian',
    name: 'Clean Obsidian',
    url: '',
    preview: '#070707',
  },
  {
    id: 'starry',
    name: 'Starry Starlight',
    url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=1600&auto=format&fit=crop&q=80',
    preview: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'misty-forest',
    name: 'Misty Pine Forest',
    url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80',
    preview: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'candle-light',
    name: 'Candlelight Cozy',
    url: 'https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=1600&auto=format&fit=crop&q=80',
    preview: 'https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'sunset-peaks',
    name: 'Sunset Mountain Peaks',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1600&auto=format&fit=crop&q=80',
    preview: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=200&auto=format&fit=crop&q=80',
  },
  {
    id: 'rose-petals',
    name: 'Velvet Rose',
    url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1600&auto=format&fit=crop&q=80',
    preview: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=200&auto=format&fit=crop&q=80',
  },
];

export default function ChatPage() {
  const router = useRouter();
  const { user, partner, couple, openMediaViewer, triggerHeartEffect } = useApp();
  const [messages, setMessages] = useState<Message[]>(() => chatService.getCachedMessages());
  const [isLoading, setIsLoading] = useState(() => chatService.getCachedMessages().length === 0);
  const [inputText, setInputText] = useState('');
  const [replyMessage, setReplyMessage] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeAttachment, setActiveAttachment] = useState<MessageAttachment | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showRightInfo, setShowRightInfo] = useState(false);
  const [activePlayingVoiceId, setActivePlayingVoiceId] = useState<string | null>(null);
  const [voiceProgress, setVoiceProgress] = useState<Record<string, number>>({});
  const [isSocketConnected, setIsSocketConnected] = useState(false);

  // Presence & Typing State
  const [partnerPresence, setPartnerPresence] = useState<UserPresence>(() => 
    chatService.getPartnerPresence(partner.id)
  );
  const [isPartnerTyping, setIsPartnerTyping] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);

  // Wallpaper State
  const [wallpaper, setWallpaper] = useState<ChatWallpaper>(() => chatService.getWallpaper());
  const [isWallpaperModalOpen, setIsWallpaperModalOpen] = useState(false);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const skipNextBottomScrollRef = useRef(false);
  const lastBottomMsgIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartRef = useRef<number>(0);
  const discardRecordingRef = useRef<boolean>(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Initialize Real Socket Connection & Mark Chat as Active
  useEffect(() => {
    chatService.initSocket(user, partner);
    chatService.setChatViewActive(true);

    const unsubConnection = chatService.subscribeConnection(connected => {
      setIsSocketConnected(connected);
    });

    const unsubPresence = chatService.subscribePresence(data => {
      if (isUserMatch(data.userId, partner)) {
        setPartnerPresence(data);
      }
    });

    const unsubTyping = chatService.subscribeTyping(data => {
      if (isUserMatch(data.userId, partner)) {
        setIsPartnerTyping(data.isTyping);
      }
    });

    const unsubWallpaper = chatService.subscribeWallpaper(updatedWp => {
      setWallpaper(updatedWp);
    });

    const unsubMessages = chatService.subscribe(updated => {
      setMessages(updated);
    });

    const unsubUnread = chatService.subscribeUnread(count => {
      setUnreadChatCount(count);
    });

    // Load initial messages and latest partner presence from backend
    chatService.fetchPartnerPresence().then(p => {
      if (p) setPartnerPresence(p);
    });

    chatService.getMessages()
      .then(res => {
        setMessages(res.data ?? []);
        setIsLoading(false);
        // Guarantee server read receipts and zero out unread badges when chat view is mounted
        chatService.markAsRead();
      })
      .catch(() => setIsLoading(false));

    return () => {
      chatService.setChatViewActive(false);
      chatService.stopTyping(user.id);
      unsubConnection();
      unsubPresence();
      unsubTyping();
      unsubWallpaper();
      unsubMessages();
      unsubUnread();
    };
  }, [user, partner]);

  const checkIsMe = useCallback((msg: Message) => {
    if ((msg as any).senderRole) {
      return (msg as any).senderRole === user.role;
    }
    const sId = String(msg.senderId || '').trim();
    const myId = String(user.id || '').trim();
    const myMongoId = String((user as any).mongoId || (user as any)._id || '').trim();

    if (sId && (sId === myId || (myMongoId && sId === myMongoId))) {
      return true;
    }

    const p1Id = String((couple as any)?.partner1Id || couple?.partner1?.id || (couple as any)?.partner1 || '').trim();
    const p2Id = String((couple as any)?.partner2Id || couple?.partner2?.id || (couple as any)?.partner2 || '').trim();

    if (user.role === 'partner1') {
      if (sId === 'user_1' || (p1Id && sId === p1Id)) return true;
      if (sId === 'user_2' || (p2Id && sId === p2Id)) return false;
    } else if (user.role === 'partner2') {
      if (sId === 'user_2' || (p2Id && sId === p2Id)) return true;
      if (sId === 'user_1' || (p1Id && sId === p1Id)) return false;
    }

    return sId === myId;
  }, [user, couple]);

  const pinnedMessages = useMemo(() => messages.filter(m => m.isPinned), [messages]);
  const filteredMessages = messages;

  const firstUnreadMsgId = useMemo(() => {
    if (unreadChatCount <= 0) return null;
    const first = filteredMessages.find(m => !m.isRead && !checkIsMe(m));
    return first ? first.id : null;
  }, [filteredMessages, unreadChatCount, checkIsMe]);

  const latestMessage = useMemo(() => {
    if (messages.length === 0) return null;
    return messages[messages.length - 1];
  }, [messages]);

  useEffect(() => {
    const lastId = messages.length > 0 ? messages[messages.length - 1].id : null;
    if (skipNextBottomScrollRef.current) {
      skipNextBottomScrollRef.current = false;
      lastBottomMsgIdRef.current = lastId;
      return;
    }
    if (lastId && lastId !== lastBottomMsgIdRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    lastBottomMsgIdRef.current = lastId;
  }, [messages]);

  // Debounced full-history search across MongoDB
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchTotal(0);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      const { results, total } = await chatService.searchMessages(q, 50);
      setSearchResults(results);
      setSearchTotal(total);
      setIsSearching(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleLoadOlder = useCallback(async () => {
    if (isLoadingOlder || !hasMoreOlder) return;
    const container = messagesScrollRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    const prevScrollTop = container?.scrollTop || 0;

    setIsLoadingOlder(true);
    skipNextBottomScrollRef.current = true;
    try {
      const { hasMore, added } = await chatService.loadOlderMessages(50);
      setHasMoreOlder(hasMore);
      if (added > 0 && container) {
        requestAnimationFrame(() => {
          const newScrollHeight = container.scrollHeight;
          container.scrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight);
        });
      }
    } finally {
      setIsLoadingOlder(false);
    }
  }, [isLoadingOlder, hasMoreOlder]);

  const handleJumpToSearchResult = useCallback(async (target: Message) => {
    skipNextBottomScrollRef.current = true;
    setIsSearchOpen(false);
    await chatService.jumpToMessageDate(target.createdAt, 50);
    setHasMoreOlder(true);
    setHighlightedMsgId(target.id);
    requestAnimationFrame(() => {
      const el = document.getElementById(`chat-msg-${target.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    setTimeout(() => {
      setHighlightedMsgId(prev => (prev === target.id ? null : prev));
    }, 2600);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputText(val);
    if (val.trim()) {
      chatService.sendTyping(user.id);
    } else {
      chatService.stopTyping(user.id);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() && !activeAttachment) return;

    chatService.stopTyping(user.id);

    if (editingMessage) {
      await chatService.editMessage(editingMessage.id, inputText);
      setEditingMessage(null);
      setInputText('');
      return;
    }

    const attachments = activeAttachment ? [activeAttachment] : undefined;
    const type: Message['type'] = activeAttachment?.type === 'audio' 
      ? 'voice' 
      : activeAttachment?.type === 'image' 
      ? 'image' 
      : activeAttachment?.type === 'video' 
      ? 'video' 
      : 'text';

    const textToSend = inputText.trim();
    setInputText('');
    setReplyMessage(null);
    setActiveAttachment(null);
    setShowEmojiPicker(false);

    await chatService.sendMessage({
      senderId: (user as any)._id || (user as any).mongoId || user.id,
      receiverId: (partner as any)._id || (partner as any).mongoId || partner.id,
      senderRole: user.role,
      content: textToSend,
      type,
      attachments,
      replyToId: replyMessage?.id,
      replyToContent: replyMessage?.content,
      replyToSenderName: replyMessage ? (isCurrentUser(replyMessage.senderId, user) ? user.name : partner.name) : undefined,
    });
  };

  const handleToggleReaction = (messageId: string, emoji: string) => {
    chatService.toggleReaction(messageId, emoji, user.id);
    if (emoji === '❤️') {
      triggerHeartEffect();
    }
  };

  const handleDeleteMessage = (messageId: string) => {
    chatService.deleteMessage(messageId);
  };

  const handleTogglePin = (messageId: string) => {
    chatService.togglePin(messageId);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingMedia(true);
    setMediaUploadError(null);

    try {
      const fileToUpload = await compressImage(file);
      const uploaded = await chatService.uploadMedia(fileToUpload);
      setActiveAttachment({
        id: `att_${Date.now()}`,
        type: uploaded.type,
        url: uploaded.url,
        name: uploaded.name,
        size: uploaded.size,
      });
    } catch (err: any) {
      setMediaUploadError(err.message || 'Media upload failed. Please try again.');
    } finally {
      setIsUploadingMedia(false);
      // Reset input value to allow selecting same file again
      e.target.value = '';
    }
  };

  const handleDownloadMedia = async (url: string, filename: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, '_blank');
    }
  };

  const handleWallpaperFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const newWp: ChatWallpaper = {
          type: 'custom',
          value: reader.result,
          opacity: wallpaper.opacity,
          blur: wallpaper.blur,
        };
        chatService.setWallpaper(newWp);
      }
    };
    reader.readAsDataURL(file);
  };

  const formatVoiceDuration = useCallback((totalSeconds?: number) => {
    const secs = Math.max(0, Math.round(totalSeconds || 0));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  }, []);

  const stopRecordingCleanup = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      discardRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopRecordingCleanup();
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    };
  }, [stopRecordingCleanup]);

  const handleToggleVoiceRecording = async () => {
    if (isRecordingVoice) {
      discardRecordingRef.current = false;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      } else {
        stopRecordingCleanup();
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMediaUploadError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      setMediaUploadError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const mimeType = preferredTypes.find(t => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      recordingStartRef.current = Date.now();
      setIsRecordingVoice(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(Math.floor((Date.now() - recordingStartRef.current) / 1000));
      }, 500);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const elapsedSeconds = Math.max(1, Math.round((Date.now() - recordingStartRef.current) / 1000));
        const wasDiscarded = discardRecordingRef.current;
        const chunks = [...audioChunksRef.current];
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        stopRecordingCleanup();

        if (wasDiscarded || chunks.length === 0) return;

        const ext = actualMime.includes('mp4') ? 'm4a' : actualMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks, { type: actualMime });
        if (blob.size === 0) return;

        const file = new File([blob], `voice_note_${Date.now()}.${ext}`, { type: actualMime });

        setIsUploadingMedia(true);
        setMediaUploadError(null);
        try {
          const uploaded = await chatService.uploadMedia(file);
          await chatService.sendMessage({
            senderId: (user as any)._id || (user as any).mongoId || user.id,
            receiverId: (partner as any)._id || (partner as any).mongoId || partner.id,
            senderRole: user.role,
            content: `Voice note (${formatVoiceDuration(elapsedSeconds)})`,
            type: 'voice',
            attachments: [
              {
                id: `att_${Date.now()}`,
                type: 'audio',
                url: uploaded.url,
                name: uploaded.name,
                size: uploaded.size,
                duration: elapsedSeconds,
              },
            ],
          });
        } catch (err: any) {
          setMediaUploadError(err?.message || 'Failed to upload voice note.');
        } finally {
          setIsUploadingMedia(false);
        }
      };

      recorder.start(250);
    } catch (err: any) {
      stopRecordingCleanup();
      setMediaUploadError(
        err?.name === 'NotAllowedError'
          ? 'Microphone permission denied. Please allow microphone access to record voice notes.'
          : err?.message || 'Could not access microphone.'
      );
    }
  };

  const handleCancelVoiceRecording = () => {
    discardRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingCleanup();
    }
  };

  const handleToggleVoicePlay = (attId: string, rawUrl: string) => {
    const audioUrl = ApiClient.resolveAssetUrl(rawUrl);
    if (!audioUrl || audioUrl === '#') {
      setMediaUploadError('This voice note has no audio file.');
      return;
    }

    if (activePlayingVoiceId === attId && audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      setActivePlayingVoiceId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }

    const audio = new Audio(audioUrl);
    audioPlayerRef.current = audio;
    setActivePlayingVoiceId(attId);

    audio.ontimeupdate = () => {
      if (audio.duration && isFinite(audio.duration)) {
        setVoiceProgress(prev => ({ ...prev, [attId]: (audio.currentTime / audio.duration) * 100 }));
      }
    };
    audio.onended = () => {
      setActivePlayingVoiceId(null);
      setVoiceProgress(prev => ({ ...prev, [attId]: 0 }));
      if (audioPlayerRef.current === audio) {
        audioPlayerRef.current = null;
      }
    };
    audio.onerror = () => {
      setActivePlayingVoiceId(null);
      setMediaUploadError('Unable to play this voice note.');
    };

    audio.play().catch(() => {
      setActivePlayingVoiceId(null);
      setMediaUploadError('Playback was blocked by the browser.');
    });
  };

  // WhatsApp-style presence indicator in header
  const presenceSubtitle = useMemo(() => {
    if (isPartnerTyping) {
      return <span className="text-emerald-400 font-medium italic">typing...</span>;
    }
    if (partnerPresence.isOnline) {
      return <span className="text-emerald-400 font-medium">Online now</span>;
    }

    const rawTime = partnerPresence.lastSeenAt || partnerPresence.lastSeen;
    if (rawTime) {
      const date = new Date(rawTime);
      if (!isNaN(date.getTime())) {
        const diffMs = Math.max(0, Date.now() - date.getTime());
        const diffMins = Math.floor(diffMs / 60000);

        if (diffMins < 1) {
          return <span className="text-[#888888]">last seen just now</span>;
        }
        if (diffMins < 60) {
          return <span className="text-[#888888]">last seen {diffMins}m ago</span>;
        }

        const now = new Date();
        const isToday = date.toDateString() === now.toDateString();
        const timeStr = formatTime(rawTime);
        if (isToday) {
          return <span className="text-[#888888]">last seen today at {timeStr}</span>;
        }
        return <span className="text-[#888888]">last seen {formatDate(rawTime, 'short')} at {timeStr}</span>;
      }
    }
    return <span className="text-[#666666]">offline</span>;
  }, [isPartnerTyping, partnerPresence]);



  return (
    <div className="flex flex-1 min-h-0 w-full overflow-hidden bg-[#070707] relative">
      {/* WHATSAPP-STYLE CONVERSATION LIST SIDEBAR */}
      <div className="hidden md:flex flex-col w-72 lg:w-80 shrink-0 border-r border-white/10 bg-[#0A0A0A]">
        {/* Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 bg-[#0E0E0E]">
          <div className="flex items-center gap-2.5">
            <UserAvatar src={user.avatar} name={user.name} size="sm" />
            <h2 className="font-serif text-sm font-medium text-white">Chats</h2>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#777777] bg-white/5 px-2 py-0.5 rounded-full border border-white/5">
            Sanctuary
          </span>
        </div>

        {/* Conversation Item */}
        <div className="p-2 space-y-1 overflow-y-auto">
          <div
            onClick={() => {
              chatService.setChatViewActive(true);
              const unreadIds = messages
                .filter((m) => !checkIsMe(m) && !m.isRead)
                .map((m) => m.id);
              if (unreadIds.length > 0) {
                chatService.markAsRead(unreadIds);
              }
            }}
            className="group flex items-center gap-3 p-3 rounded-2xl bg-white/10 border border-white/10 cursor-pointer shadow-sm transition-all"
          >
            <UserAvatar
              src={partner.avatar}
              name={partner.name}
              size="md"
              showOnlineBadge={false}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <h4 className="font-serif text-sm font-medium text-white truncate">
                  {partner.name}
                </h4>
                {latestMessage && (
                  <span className="text-[10px] font-mono text-[#777777]">
                    {formatTime(latestMessage.createdAt)}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between mt-0.5">
                <div className="flex items-center gap-1 text-xs text-[#888888] truncate max-w-[170px]">
                  {latestMessage ? (
                    <>
                      {checkIsMe(latestMessage) && (
                        <span>
                          {latestMessage.status === 'read' || latestMessage.isRead ? (
                            <CheckCheck className="h-3 w-3 text-sky-400 shrink-0 inline" />
                          ) : latestMessage.status === 'delivered' || latestMessage.isDelivered ? (
                            <CheckCheck className="h-3 w-3 text-[#777777] shrink-0 inline" />
                          ) : (
                            <Check className="h-3 w-3 text-[#777777] shrink-0 inline" />
                          )}
                        </span>
                      )}
                      <span className="truncate font-light text-white/80">
                        {latestMessage.type === 'voice'
                          ? '🎤 Voice message'
                          : latestMessage.type === 'image'
                          ? '📷 Photo'
                          : latestMessage.type === 'video'
                          ? '📹 Video'
                          : latestMessage.content}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#666666] italic">No messages yet</span>
                  )}
                </div>

                {/* Red Circular Unread Badge */}
                {unreadChatCount > 0 && (
                  <span className="flex h-5 min-w-[20px] px-1.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white shadow-sm ring-1 ring-black">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Chat Column */}
      <div className="relative flex flex-1 min-h-0 flex-col overflow-hidden border-r border-white/5">
        {/* Chat Top Header */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 bg-[#0A0A0A]/95 px-3 sm:px-6 backdrop-blur-md z-20 shrink-0">
          <div className="flex items-center gap-3">
            <UserAvatar
              src={partner.avatar}
              name={partner.name}
              size="lg"
              showOnlineBadge={false}
            />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-sm sm:text-base font-medium text-white">
                  {partner.name} <span className="text-xs text-[#777777] font-normal">({partner.nickname})</span>
                </h2>
                {!isSocketConnected && (
                  <span className="flex items-center gap-1 text-[10px] font-mono text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full border border-amber-400/20" title="Reconnecting to real-time socket...">
                    <WifiOff className="h-2.5 w-2.5" />
                    Connecting
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSearchOpen(prev => !prev)}
              aria-label="Search messages"
              title="Search chat history"
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                isSearchOpen || searchQuery.trim()
                  ? 'bg-white text-black border-white'
                  : 'bg-[#141414] border-white/10 text-[#AAAAAA] hover:text-white'
              }`}
            >
              <Search className="h-4 w-4" />
            </button>

            {/* Chat Wallpaper Button */}
            <button
              onClick={() => setIsWallpaperModalOpen(true)}
              aria-label="Change Chat Wallpaper"
              title="Chat Wallpaper"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#141414] border border-white/10 text-[#AAAAAA] hover:text-white transition-colors"
            >
              <Palette className="h-4 w-4" />
            </button>

            <button
              onClick={() => triggerHeartEffect()}
              aria-label="Send Heart"
              title="Send Heart"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#141414] border border-white/10 text-white hover:bg-white hover:text-black transition-colors"
            >
              <Heart className="h-4 w-4 fill-current" />
            </button>

            <button
              onClick={() => setShowRightInfo(prev => !prev)}
              aria-label="Chat Info"
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                showRightInfo ? 'bg-white text-black border-white' : 'bg-[#141414] border-white/10 text-[#AAAAAA] hover:text-white'
              }`}
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* WhatsApp / Instagram-style Full-History Search Drawer */}
        {isSearchOpen && (
          <div className="border-b border-white/10 bg-[#0B0B0B]/95 backdrop-blur-md px-3 sm:px-6 py-3 space-y-2.5 z-20">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#777777]" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Search words across all messages..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full h-9 rounded-full bg-[#161616] pl-9 pr-8 text-xs text-white placeholder-[#666666] border border-white/10 focus:outline-none focus:border-white/30"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2 text-[#777777] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setSearchQuery('');
                }}
                className="text-xs font-mono text-[#888888] hover:text-white px-2"
              >
                Close
              </button>
            </div>

            {searchQuery.trim() && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-[#777777]">
                  <span>
                    {isSearching
                      ? 'Searching chat history...'
                      : `${searchTotal} ${searchTotal === 1 ? 'match' : 'matches'} found${searchTotal > searchResults.length ? ` (showing latest ${searchResults.length})` : ''}`}
                  </span>
                </div>

                {searchResults.length > 0 && (
                  <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                    {searchResults.map(resMsg => {
                      const fromMe = checkIsMe(resMsg);
                      return (
                        <button
                          key={`search_${resMsg.id}`}
                          type="button"
                          onClick={() => void handleJumpToSearchResult(resMsg)}
                          className="w-full text-left rounded-xl bg-[#141414] hover:bg-[#1C1C1C] border border-white/5 hover:border-white/20 px-3 py-2 transition-colors space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#888888]">
                            <span className="text-white font-medium">
                              {fromMe ? user.name : partner.name}
                            </span>
                            <span>
                              {formatDate(resMsg.createdAt, 'short')} · {formatTime(resMsg.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[#CCCCCC] line-clamp-2 break-words">
                            {resMsg.content}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Pinned Messages Bar */}
        {pinnedMessages.length > 0 && (
          <div className="flex items-center justify-between bg-[#111111]/90 backdrop-blur-md px-4 py-2 border-b border-white/5 text-xs text-[#AAAAAA] z-10">
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="h-3.5 w-3.5 text-white shrink-0" />
              <span className="font-mono text-[11px] text-[#777777] uppercase">Pinned:</span>
              <p className="truncate text-white text-xs">{pinnedMessages[pinnedMessages.length - 1].content}</p>
            </div>
            <span className="text-[10px] font-mono text-[#666666] shrink-0 ml-2">
              {pinnedMessages.length} pinned
            </span>
          </div>
        )}

        {/* Messages Scroll Area with WhatsApp-like Wallpaper Background */}
        <div className="relative flex-1 overflow-hidden flex flex-col">
          {/* Custom Wallpaper Backdrop */}
          {wallpaper.value && (
            <div
              className="absolute inset-0 pointer-events-none transition-all duration-500 bg-cover bg-center"
              style={{
                backgroundImage: wallpaper.type === 'color' ? 'none' : `url(${wallpaper.value})`,
                backgroundColor: wallpaper.type === 'color' ? wallpaper.value : '#070707',
                opacity: (wallpaper.opacity ?? 100) / 100,
                filter: `blur(${wallpaper.blur ?? 0}px)`,
              }}
            />
          )}

          {/* Darkening tint overlay for maximum message legibility */}
          <div className="absolute inset-0 pointer-events-none bg-black/60" />

          {/* Messages Container */}
          <div
            ref={messagesScrollRef}
            onScroll={(e) => {
              if (e.currentTarget.scrollTop < 100 && hasMoreOlder && !isLoadingOlder && !isLoading) {
                void handleLoadOlder();
              }
            }}
            className="relative flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 z-10"
          >
            <div className="flex flex-col items-center gap-2 my-2">
              <span className="rounded-full bg-black/70 backdrop-blur-md px-3.5 py-1 text-[10px] font-mono text-[#888888] border border-white/10 shadow-sm">
                🔒 End-to-end private sanctuary between {user.name} &amp; {partner.name}
              </span>
              {!isLoading && messages.length > 0 && (
                hasMoreOlder ? (
                  <button
                    type="button"
                    onClick={() => void handleLoadOlder()}
                    disabled={isLoadingOlder}
                    className="rounded-full bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-1 text-[10px] font-mono text-[#AAAAAA] hover:text-white transition-colors"
                  >
                    {isLoadingOlder ? 'Loading older messages...' : '↑ Load older messages'}
                  </button>
                ) : (
                  <span className="text-[10px] font-mono text-[#666666]">
                    Beginning of your conversation
                  </span>
                )
              )}
            </div>

            {isLoading ? (
              <div className="space-y-4 py-4">
                <div className="flex flex-col items-start space-y-1 max-w-xs">
                  <Skeleton className="h-10 w-48 rounded-2xl rounded-bl-sm" />
                </div>
                <div className="flex flex-col items-end space-y-1 ml-auto max-w-xs">
                  <Skeleton className="h-12 w-56 rounded-2xl rounded-br-sm" />
                </div>
                <div className="flex flex-col items-start space-y-1 max-w-xs">
                  <Skeleton className="h-16 w-64 rounded-2xl rounded-bl-sm" />
                </div>
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h4 className="font-serif text-base text-white">Our Private Sanctuary Chat</h4>
                <p className="text-xs text-[#777777] max-w-xs font-light leading-relaxed">
                  No messages yet. Send your first whisper to {partner.name} below.
                </p>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isMe = checkIsMe(msg);

                return (
                  <React.Fragment key={msg.id}>
                    <div id={`chat-msg-${msg.id}`} className={highlightedMsgId === msg.id ? 'rounded-2xl ring-2 ring-white/60 transition-all' : ''}>
                    {/* In-chat unread separator: displays only when genuine unread incoming messages exist */}
                    {msg.id === firstUnreadMsgId && (
                      <div className="flex items-center justify-center my-4 w-full py-1">
                        <div className="flex-1 border-t border-rose-500/20" />
                        <span className="mx-3 rounded-full bg-rose-500/10 border border-rose-500/30 px-3.5 py-0.5 text-[10px] font-mono font-medium text-rose-400 shadow-sm tracking-wide">
                          {unreadChatCount} Unread {unreadChatCount === 1 ? 'Message' : 'Messages'}
                        </span>
                        <div className="flex-1 border-t border-rose-500/20" />
                      </div>
                    )}

                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.15 }}
                      className={`group relative flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                    {/* Story reply card reference if exists */}
                    {(msg as any).storyReference && (
                      <div
                        onClick={() => router.push('/stories')}
                        className={`mb-1.5 flex items-center gap-2.5 max-w-sm rounded-xl bg-black/60 border border-white/20 p-2 text-left cursor-pointer hover:bg-black/80 transition-colors backdrop-blur-md ${isMe ? 'mr-2' : 'ml-2'}`}
                      >
                        {(msg as any).storyReference.mediaUrl && (
                          <img
                            src={ApiClient.resolveAssetUrl((msg as any).storyReference.mediaUrl)}
                            alt="Story"
                            className="h-10 w-10 rounded-lg object-cover border border-white/10 shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-white/50 block">Story Reply</span>
                          <p className="text-[11px] text-white/90 truncate">{(msg as any).storyReference.caption || 'View Story'}</p>
                        </div>
                      </div>
                    )}

                    {/* Reply context if exists */}
                    {msg.replyToContent && (
                      <div className={`mb-1 max-w-sm rounded-xl bg-black/60 border border-white/15 px-3 py-1 text-[11px] text-[#AAAAAA] backdrop-blur-sm ${isMe ? 'mr-2' : 'ml-2'}`}>
                        <span className="font-semibold text-white">{msg.replyToSenderName}:</span> {msg.replyToContent}
                      </div>
                    )}

                    <div className="relative flex items-end gap-1.5 group max-w-[88%] sm:max-w-md">
                      {/* Action triggers for hovering message */}
                      <div className={`absolute top-0 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:flex items-center gap-1 z-20 ${
                        isMe ? 'right-full mr-1.5' : 'left-full ml-1.5'
                      }`}>
                        <button
                          onClick={() => setReplyMessage(msg)}
                          className="p-1 rounded-full bg-[#181818] border border-white/10 text-[#AAAAAA] hover:text-white"
                          title="Reply"
                        >
                          <Reply className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => handleTogglePin(msg.id)}
                          className={`p-1 rounded-full border transition-colors ${
                            msg.isPinned ? 'bg-white text-black border-white' : 'bg-[#181818] border-white/10 text-[#AAAAAA] hover:text-white'
                          }`}
                          title="Pin message"
                        >
                          <Pin className="h-3 w-3" />
                        </button>
                        {isMe && (
                          <button
                            onClick={() => handleDeleteMessage(msg.id)}
                            className="p-1 rounded-full bg-[#181818] border border-white/10 text-[#AAAAAA] hover:text-red-400"
                            title="Delete message"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>

                      {/* WhatsApp-Style Chat Bubble with Natural Wrapping */}
                      <div
                        className={`relative rounded-2xl px-4 py-2.5 text-xs sm:text-sm shadow-md backdrop-blur-md transition-all max-w-full overflow-hidden ${
                          isMe
                            ? 'bg-gradient-to-b from-[#282828] to-[#1C1C1C] text-white rounded-tr-none border border-white/20 shadow-[0_4px_16px_rgba(0,0,0,0.6)]'
                            : 'bg-[#121212]/95 text-[#EDEDED] rounded-tl-none border border-white/15 shadow-[0_4px_12px_rgba(0,0,0,0.5)]'
                        }`}
                      >
                        {/* Attached Media (Image / Playable Video / Voice) */}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mb-2 space-y-2">
                            {msg.attachments.map(att => (
                              <div key={att.id} className="overflow-hidden rounded-xl">
                                {/* Image Display & Download */}
                                {att.type === 'image' && (
                                  <div className="relative group/media overflow-hidden rounded-xl">
                                    <img
                                      src={ApiClient.resolveAssetUrl(att.url)}
                                      alt="attachment"
                                      onClick={() => openMediaViewer([ApiClient.resolveAssetUrl(att.url)])}
                                      className="max-h-72 w-auto max-w-full object-cover cursor-pointer rounded-xl hover:opacity-95 transition-opacity"
                                    />
                                    <div className="absolute top-2 right-2 opacity-0 group-hover/media:opacity-100 transition-opacity">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const dateStr = new Date(msg.createdAt).toISOString().split('T')[0];
                                          handleDownloadMedia(ApiClient.resolveAssetUrl(att.url), `Ray-Chat-Photo-${dateStr}.jpg`);
                                        }}
                                        title="Download original photo"
                                        className="p-1.5 rounded-full bg-black/75 backdrop-blur-md text-white border border-white/20 hover:scale-110 active:scale-95 transition-transform"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {/* Native Playable Video Display & Download */}
                                {att.type === 'video' && (
                                  <div className="relative group/media overflow-hidden rounded-xl bg-black border border-white/10">
                                    <video
                                      src={ApiClient.resolveAssetUrl(att.url)}
                                      controls
                                      playsInline
                                      preload="metadata"
                                      className="max-h-72 w-full rounded-xl object-contain bg-black"
                                    />
                                    <div className="absolute top-2 right-2 opacity-0 group-hover/media:opacity-100 transition-opacity">
                                      <button
                                        onClick={() => {
                                          const dateStr = new Date(msg.createdAt).toISOString().split('T')[0];
                                          handleDownloadMedia(ApiClient.resolveAssetUrl(att.url), `Ray-Chat-Video-${dateStr}.mp4`);
                                        }}
                                        title="Download original video"
                                        className="p-1.5 rounded-full bg-black/75 backdrop-blur-md text-white border border-white/20 hover:scale-110 active:scale-95 transition-transform"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {/* Voice note playback */}
                                {att.type === 'audio' && (
                                  <div className={`flex items-center gap-3 p-2 rounded-xl ${isMe ? 'bg-black/10' : 'bg-white/10'}`}>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleVoicePlay(att.id, att.url)}
                                      aria-label={activePlayingVoiceId === att.id ? 'Pause voice note' : 'Play voice note'}
                                      className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center ${isMe ? 'bg-black text-white' : 'bg-white text-black'}`}
                                    >
                                      {activePlayingVoiceId === att.id ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
                                    </button>
                                    <div className="flex-1 min-w-[110px]">
                                      <div className="h-1.5 bg-current/20 rounded-full w-28 overflow-hidden">
                                        <div
                                          className="h-full bg-current rounded-full transition-all duration-150"
                                          style={{ width: `${voiceProgress[att.id] || 0}%` }}
                                        />
                                      </div>
                                      <span className="text-[10px] font-mono mt-1 block opacity-70">
                                        {formatVoiceDuration(att.duration)}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Content with natural wrapping */}
                        {msg.content && (
                          <p className="leading-relaxed whitespace-pre-wrap break-words font-light">
                            {msg.content}
                          </p>
                        )}

                        {/* Metadata row with real WhatsApp delivery ticks */}
                        <div className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono select-none ${
                          isMe ? 'text-[#555555]' : 'text-[#888888]'
                        }`}>
                          {msg.isPinned && <Pin className="h-2.5 w-2.5" />}
                          {msg.isEdited && <span>edited</span>}
                          <span>{formatTime(msg.createdAt)}</span>

                          {/* WhatsApp Status Indicators for Outgoing Messages */}
                          {isMe && (
                            <span className="flex items-center ml-0.5">
                              {msg.status === 'sending' ? (
                                <span className="h-2.5 w-2.5 rounded-full border border-current border-t-transparent animate-spin inline-block opacity-70" title="Sending message..." />
                              ) : msg.status === 'failed' ? (
                                <button
                                  onClick={() => chatService.retryMessage(msg.id)}
                                  className="text-red-500 hover:text-red-400 flex items-center gap-1"
                                  title="Message failed to send. Click to retry."
                                >
                                  <AlertCircle className="h-3 w-3" />
                                  <span className="text-[9px] underline">Retry</span>
                                </button>
                              ) : msg.status === 'read' || msg.isRead ? (
                                <span title={`Read ${msg.readAt ? formatTime(msg.readAt) : ''}`}>
                                  <CheckCheck className="h-3.5 w-3.5 text-sky-400" />
                                </span>
                              ) : msg.status === 'delivered' || msg.isDelivered ? (
                                <span title={`Delivered ${msg.deliveredAt ? formatTime(msg.deliveredAt) : ''}`}>
                                  <CheckCheck className="h-3.5 w-3.5 text-[#888888]" />
                                </span>
                              ) : (
                                <span title="Sent to server">
                                  <Check className="h-3.5 w-3.5 text-[#888888]" />
                                </span>
                              )}
                            </span>
                          )}
                        </div>

                        {/* Quick Reactions Bar below message */}
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="absolute -bottom-3 right-2 flex items-center gap-1 bg-[#222222] border border-white/20 rounded-full px-1.5 py-0.5 shadow-md">
                            {msg.reactions.map((r, i) => (
                              <span key={i} className="text-xs cursor-pointer hover:scale-125 transition-transform" onClick={() => handleToggleReaction(msg.id, r.emoji)}>
                                {r.emoji}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                  </div>
                </React.Fragment>
                );
              })
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Reply Context Preview */}
        {replyMessage && (
          <div className="flex items-center justify-between bg-[#121212] px-4 py-2 border-t border-white/10 text-xs text-[#AAAAAA] z-20">
            <div className="flex items-center gap-2 min-w-0">
              <Reply className="h-3.5 w-3.5 text-white shrink-0" />
              <div className="min-w-0">
                <span className="font-semibold text-white block text-[11px]">
                  Replying to {replyMessage.senderId === user.id ? 'yourself' : partner.name}
                </span>
                <p className="truncate text-xs text-[#888888]">{replyMessage.content}</p>
              </div>
            </div>
            <button onClick={() => setReplyMessage(null)} className="p-1 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Upload in-progress indicator */}
        {isUploadingMedia && (
          <div className="flex items-center gap-2 bg-[#141414] px-4 py-2 border-t border-white/10 text-xs text-white z-20">
            <Loader2 className="h-4 w-4 animate-spin text-white" />
            <span>Uploading media to secure sanctuary storage...</span>
          </div>
        )}

        {/* Upload error banner */}
        {mediaUploadError && (
          <div className="flex items-center justify-between bg-red-950/80 border-t border-red-500/30 px-4 py-2 text-xs text-red-200 z-20">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-red-400" />
              <span>{mediaUploadError}</span>
            </div>
            <button onClick={() => setMediaUploadError(null)} className="p-1 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Attachment preview if selected */}
        {activeAttachment && (
          <div className="flex items-center justify-between bg-[#121212] px-4 py-2 border-t border-white/10 text-xs text-white z-20">
            <div className="flex items-center gap-3 min-w-0">
              {activeAttachment.type === 'image' ? (
                <img src={activeAttachment.url} alt="preview" className="h-8 w-8 rounded-lg object-cover border border-white/20 shrink-0" />
              ) : (
                <ImageIcon className="h-4 w-4 text-white shrink-0" />
              )}
              <span className="truncate">{activeAttachment.name}</span>
              <span className="text-[10px] font-mono text-[#777777] shrink-0">({activeAttachment.size})</span>
            </div>
            <button onClick={() => setActiveAttachment(null)} className="p-1 hover:text-red-400">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Input Bar */}
        <div className="border-t border-white/10 bg-[#0A0A0A]/95 p-2 sm:p-4 backdrop-blur-md z-20 shrink-0">
          <form onSubmit={handleSendMessage} className="flex items-center gap-1.5 sm:gap-2">
            {/* Attachment Button */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              className="hidden"
              accept="image/*,video/*,audio/*"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach File"
              title="Attach photo or video"
              className="flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-[#141414] border border-white/10 text-[#AAAAAA] hover:text-white transition-colors"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            {/* Mobile Camera Input */}
            <input
              type="file"
              ref={cameraInputRef}
              onChange={handleFileUpload}
              className="hidden"
              accept="image/*"
              capture="environment"
            />
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              aria-label="Take Photo"
              title="Take Photo with Camera"
              className="flex sm:hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141414] border border-white/10 text-[#AAAAAA] hover:text-white transition-colors"
            >
              <Camera className="h-4 w-4" />
            </button>

            {/* Emoji Trigger */}
            <button
              type="button"
              onClick={() => setShowEmojiPicker(prev => !prev)}
              aria-label="Emoji Picker"
              className={`flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                showEmojiPicker ? 'bg-white text-black border-white' : 'bg-[#141414] border-white/10 text-[#AAAAAA] hover:text-white'
              }`}
            >
              <Smile className="h-4 w-4" />
            </button>

            {/* Voice Record Button */}
            <button
              type="button"
              onClick={handleToggleVoiceRecording}
              disabled={isUploadingMedia}
              aria-label={isRecordingVoice ? 'Stop & Send Voice Note' : 'Record Voice Note'}
              title={isRecordingVoice ? 'Tap to stop & send' : 'Tap to record voice note'}
              className={`flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full border transition-all ${
                isRecordingVoice
                  ? 'bg-red-500 text-white border-red-500 animate-pulse'
                  : 'bg-[#141414] border-white/10 text-[#AAAAAA] hover:text-white'
              }`}
            >
              <Mic className="h-4 w-4" />
            </button>

            {isRecordingVoice && (
              <button
                type="button"
                onClick={handleCancelVoiceRecording}
                aria-label="Cancel voice recording"
                title="Discard recording"
                className="flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#1a1a1a] text-[#CCCCCC] hover:text-rose-400 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {/* Text Input */}
            <input
              type="text"
              value={inputText}
              onChange={handleInputChange}
              placeholder={
                isRecordingVoice
                  ? `Recording ${formatVoiceDuration(recordingSeconds)} — tap mic to send`
                  : `Message ${partner.name}...`
              }
              className="clay-input flex-1 min-w-0 h-9 sm:h-11 px-3 sm:px-4 text-xs sm:text-sm font-light placeholder-[#555555]"
            />

            {/* Send Button */}
            <button
              type="submit"
              disabled={(!inputText.trim() && !activeAttachment) || isUploadingMedia}
              className={`clay-btn h-9 sm:h-11 px-3 sm:px-5 shrink-0 rounded-full flex items-center justify-center transition-all ${
                (inputText.trim() || activeAttachment) && !isUploadingMedia
                  ? 'clay-btn-primary'
                  : 'bg-[#141414] border border-white/5 text-[#444444] cursor-not-allowed'
              }`}
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {/* Full Searchable Unicode Emoji Picker */}
          {showEmojiPicker && (
            <div className="absolute bottom-20 left-3 sm:left-6 z-50">
              <EmojiPicker
                onSelect={(emoji) => {
                  setInputText(prev => prev + emoji);
                  chatService.sendTyping(user.id);
                  if (emoji === '❤️') triggerHeartEffect();
                }}
                onClose={() => setShowEmojiPicker(false)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Right Info Drawer */}
      <AnimatePresence>
        {showRightInfo && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowRightInfo(false)}
              className="lg:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '100%', opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="fixed lg:static inset-y-0 right-0 z-50 lg:z-auto w-80 max-w-[85vw] flex flex-col border-l border-white/10 bg-[#0A0A0A] p-5 sm:p-6 shrink-0 overflow-y-auto shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 lg:hidden border-b border-white/10 mb-4">
                <span className="font-serif text-sm text-white font-medium">Partner Profile</span>
                <button
                  onClick={() => setShowRightInfo(false)}
                  className="p-1.5 rounded-full text-[#777777] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="text-center pb-6 border-b border-white/10">
                <UserAvatar
                  src={partner.avatar}
                  name={partner.name}
                  size="xl"
                  className="mx-auto mb-3 border-2 border-white/20 shadow-xl"
                />
                <h3 className="font-serif text-lg text-white font-normal">{partner.name}</h3>
                <p className="text-xs text-[#777777]">{partner.nickname}</p>
                <p className="mt-2 text-xs text-[#AAAAAA] font-light italic">
                  &ldquo;{partner.bio}&rdquo;
                </p>
              </div>

              <div className="py-4 space-y-4">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#777777]">Favorite Song</span>
                  <p className="text-xs text-white mt-0.5">{partner.favoriteSong}</p>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#777777]">Favorite Place</span>
                  <p className="text-xs text-white mt-0.5">{partner.favoritePlace}</p>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#777777]">Shared Pinned Messages</span>
                  <p className="text-xs text-white mt-0.5">{pinnedMessages.length} saved in this chat</p>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* WhatsApp-Style Chat Wallpaper Customizer Modal */}
      <Modal
        isOpen={isWallpaperModalOpen}
        onClose={() => setIsWallpaperModalOpen(false)}
        title="Chat Wallpaper"
      >
        <div className="space-y-6 pt-2 select-none">
          <p className="text-xs text-[#888888] font-light">
            Choose a romantic background wallpaper for your private sanctuary chat.
          </p>

          {/* Presets Grid */}
          <div className="space-y-2">
            <span className="text-[11px] font-mono uppercase text-[#AAAAAA]">Curated Presets</span>
            <div className="grid grid-cols-3 gap-2.5">
              {WALLPAPER_PRESETS.map(preset => {
                const isSelected = wallpaper.value === preset.url;
                return (
                  <div
                    key={preset.id}
                    onClick={() => {
                      chatService.setWallpaper({
                        type: preset.url ? 'preset' : 'color',
                        value: preset.url || '#070707',
                        opacity: wallpaper.opacity,
                        blur: wallpaper.blur,
                      });
                    }}
                    className={`relative rounded-2xl overflow-hidden cursor-pointer border-2 transition-all p-1 ${
                      isSelected ? 'border-white scale-105 shadow-lg' : 'border-white/10 hover:border-white/40'
                    }`}
                  >
                    <div
                      className="h-20 w-full rounded-xl bg-cover bg-center flex items-end justify-center p-1.5"
                      style={{
                        backgroundImage: preset.url ? `url(${preset.preview})` : 'none',
                        backgroundColor: preset.preview.startsWith('#') ? preset.preview : '#111111',
                      }}
                    >
                      <span className="text-[10px] font-mono text-white bg-black/70 px-2 py-0.5 rounded-full line-clamp-1">
                        {preset.name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Custom Image URL or Upload */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <span className="text-[11px] font-mono uppercase text-[#AAAAAA]">Custom Background</span>
            
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Paste image URL (https://...)"
                value={customWallpaperUrl}
                onChange={e => setCustomWallpaperUrl(e.target.value)}
                className="clay-input flex-1 h-9 px-3 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!customWallpaperUrl.trim()) return;
                  chatService.setWallpaper({
                    type: 'custom',
                    value: customWallpaperUrl.trim(),
                    opacity: wallpaper.opacity,
                    blur: wallpaper.blur,
                  });
                  setCustomWallpaperUrl('');
                }}
                className="clay-btn clay-btn-primary px-3 text-xs"
              >
                Apply
              </button>
            </div>

            <div className="flex items-center justify-between">
              <input
                type="file"
                ref={wallpaperInputRef}
                onChange={handleWallpaperFileUpload}
                accept="image/*"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => wallpaperInputRef.current?.click()}
                className="clay-btn px-4 py-2 rounded-xl text-xs flex items-center gap-2 text-white bg-[#181818] border border-white/10 hover:bg-white hover:text-black"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload from Device
              </button>

              <button
                type="button"
                onClick={() => {
                  chatService.setWallpaper({
                    type: 'color',
                    value: '#070707',
                    opacity: 100,
                    blur: 0,
                  });
                }}
                className="text-xs text-[#777777] hover:text-white font-mono"
              >
                Reset to Default
              </button>
            </div>
          </div>

          {/* Opacity & Blur Sliders */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-xs text-[#AAAAAA]">
              <span>Wallpaper Opacity</span>
              <span className="font-mono text-white">{wallpaper.opacity ?? 100}%</span>
            </div>
            <input
              type="range"
              min="20"
              max="100"
              value={wallpaper.opacity ?? 100}
              onChange={e => {
                chatService.setWallpaper({
                  ...wallpaper,
                  opacity: Number(e.target.value),
                });
              }}
              className="w-full accent-white"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
