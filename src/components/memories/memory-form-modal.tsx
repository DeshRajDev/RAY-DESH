'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Clock,
  Film,
  Image as ImageIcon,
  Images,
  Link2,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Sparkles,
  Star,
  Tag,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { MediaAsset, Memory, MemoryCategory } from '@/types';
import { memoryService, SaveMemoryPayload } from '@/services/memory.service';
import { mediaService } from '@/services/media.service';
import { ApiClient } from '@/services/api/client';
import { Modal } from '@/components/ui/modal';
import { MediaPickerModal } from '@/components/media/MediaPickerModal';

function getTodayYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MEMORY_FORM_CATEGORIES: Exclude<MemoryCategory, 'All'>[] = [
  'Photos',
  'Videos',
  'Screenshots',
  'Trips',
  'Dates',
  'Birthdays',
  'Special Moments',
  'Sad Moments',
];

interface MediaDraftItem {
  url: string;
  caption: string;
}

interface UploadingItem {
  id: string;
  fileName: string;
  progress: number;
  status: 'uploading' | 'error';
  error?: string;
  replaceIndex?: number;
}

interface MemoryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMemory?: Memory | null;
  onSaved?: (memory: Memory) => void;
}

function toInputDateYMD(isoOrDate?: string): string {
  if (!isoOrDate) return getTodayYMD();
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return getTodayYMD();
  return d.toISOString().slice(0, 10);
}

function isValidOnlineUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /^(blob:|data:)/i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isVideoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /\.(mp4|webm|mov|m4v|ogg|mkv|3gp)(\?|#|$)/i.test(lower) ||
    lower.includes('/video/upload/')
  );
}

export function MemoryFormModal({
  isOpen,
  onClose,
  initialMemory = null,
  onSaved,
}: MemoryFormModalProps) {
  if (!isOpen) return null;

  return (
    <MemoryFormModalInner
      key={initialMemory ? `edit-${initialMemory.id}-${initialMemory.updatedAt || ''}` : 'create-memory'}
      isOpen={isOpen}
      onClose={onClose}
      initialMemory={initialMemory}
      onSaved={onSaved}
    />
  );
}

function MemoryFormModalInner({
  isOpen,
  onClose,
  initialMemory = null,
  onSaved,
}: MemoryFormModalProps) {
  const isEditMode = Boolean(initialMemory);

  const [title, setTitle] = useState(() => initialMemory?.title || '');
  const [description, setDescription] = useState(() => initialMemory?.description || '');
  const [dateYMD, setDateYMD] = useState(() =>
    initialMemory ? toInputDateYMD(initialMemory.date) : getTodayYMD()
  );
  const [time, setTime] = useState(() => initialMemory?.time || '');
  const [category, setCategory] = useState<Exclude<MemoryCategory, 'All'>>(() =>
    initialMemory?.category && initialMemory.category !== 'All'
      ? initialMemory.category
      : 'Photos'
  );
  const [location, setLocation] = useState(() => initialMemory?.location || '');
  const [tagsInput, setTagsInput] = useState(() =>
    initialMemory ? (initialMemory.tags || []).join(', ') : ''
  );
  const [mediaItems, setMediaItems] = useState<MediaDraftItem[]>(() => {
    if (!initialMemory) return [];
    const rawUrls = (
      initialMemory.mediaUrls && initialMemory.mediaUrls.length > 0
        ? initialMemory.mediaUrls
        : initialMemory.coverUrl
        ? [initialMemory.coverUrl]
        : []
    ).filter(Boolean);
    const captions = initialMemory.imageCaptions || [];
    return rawUrls.map((url, idx) => ({
      url,
      caption: captions[idx] || '',
    }));
  });

  // Online URL input & preview state
  const [onlineUrlInput, setOnlineUrlInput] = useState('');
  const [onlinePreviewStatus, setOnlinePreviewStatus] = useState<'idle' | 'loading' | 'valid' | 'error'>('idle');

  // Upload queue & form status
  const [uploadingQueue, setUploadingQueue] = useState<UploadingItem[]>([]);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const photoFileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdxRef = useRef<number | null>(null);

  const handleDateChange = (nextDate: string) => {
    setDateYMD(nextDate);
  };

  const uploadDeviceFiles = async (files: File[], replaceIndex?: number) => {
    setErrorMsg(null);

    for (const file of files) {
      const isSupported =
        file.type.startsWith('image/') ||
        file.type.startsWith('video/') ||
        /\.(jpg|jpeg|png|webp|gif|heic|heif|dng|avif|mp4|mov|webm)$/i.test(file.name);

      if (!isSupported) {
        setErrorMsg(`Unsupported file format for "${file.name}". Please choose an image or video.`);
        continue;
      }

      if (file.size > 100 * 1024 * 1024) {
        setErrorMsg(`File "${file.name}" exceeds the 100MB limit.`);
        continue;
      }

      const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setUploadingQueue((prev) => [
        ...prev,
        { id: uploadId, fileName: file.name, progress: 0, status: 'uploading', replaceIndex },
      ]);

      try {
        const uploadTask = mediaService.uploadFile(
          file,
          {
            title: title.trim() || file.name.replace(/\.[^/.]+$/, ''),
            categories: ['memories'],
            takenAt: dateYMD ? new Date(`${dateYMD}T12:00:00Z`).toISOString() : undefined,
          },
          (pct) => {
            setUploadingQueue((prev) =>
              prev.map((u) => (u.id === uploadId ? { ...u, progress: pct } : u))
            );
          }
        );

        const res = await uploadTask.promise;
        if (!res || !res.success || !res.data?.url) {
          throw new Error('Upload completed without a valid persistent URL.');
        }

        const persistentUrl = res.data.url;
        if (/^(blob:|data:)/i.test(persistentUrl)) {
          throw new Error('Temporary browser URLs cannot be saved as permanent photos.');
        }

        setMediaItems((prev) => {
          if (typeof replaceIndex === 'number' && prev[replaceIndex]) {
            const copy = [...prev];
            copy[replaceIndex] = { url: persistentUrl, caption: copy[replaceIndex].caption };
            return copy;
          }
          if (prev.some((item) => item.url === persistentUrl)) return prev;
          return [...prev, { url: persistentUrl, caption: '' }];
        });

        setUploadingQueue((prev) => prev.filter((u) => u.id !== uploadId));
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : `Failed to upload ${file.name}`;
        setUploadingQueue((prev) =>
          prev.map((u) =>
            u.id === uploadId ? { ...u, status: 'error', error: message } : u
          )
        );
      }
    }
  };

  const handleMultiFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';
    await uploadDeviceFiles(files);
  };

  const handleReplaceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    const idx = replaceTargetIdxRef.current;
    replaceTargetIdxRef.current = null;
    if (!fileList || fileList.length === 0 || idx === null) return;
    const file = fileList[0];
    e.target.value = '';
    await uploadDeviceFiles([file], idx);
  };

  const handleAddOnlineUrl = () => {
    const trimmed = onlineUrlInput.trim();
    if (!trimmed) return;

    if (!isValidOnlineUrl(trimmed)) {
      setErrorMsg(
        'Please enter a valid online image URL starting with https:// or http:// (temporary blob: or data: URLs are not allowed).'
      );
      return;
    }

    if (mediaItems.some((item) => item.url === trimmed)) {
      setOnlineUrlInput('');
      setOnlinePreviewStatus('idle');
      return;
    }

    setErrorMsg(null);
    setMediaItems((prev) => [...prev, { url: trimmed, caption: '' }]);
    setOnlineUrlInput('');
    setOnlinePreviewStatus('idle');
  };

  const handleSelectFromLibrary = (selectedAssets: MediaAsset[]) => {
    if (selectedAssets.length === 0) return;
    setMediaItems((prev) => {
      const next = [...prev];
      for (const asset of selectedAssets) {
        if (asset.url && !next.some((item) => item.url === asset.url)) {
          next.push({ url: asset.url, caption: asset.caption || '' });
        }
      }
      return next;
    });
  };

  const handleMakeCover = (index: number) => {
    if (index <= 0 || index >= mediaItems.length) return;
    setMediaItems((prev) => {
      const copy = [...prev];
      const [chosen] = copy.splice(index, 1);
      copy.unshift(chosen);
      return copy;
    });
  };

  const handleRemoveMedia = (index: number) => {
    setMediaItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCaptionChange = (index: number, caption: string) => {
    setMediaItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, caption } : item))
    );
  };

  const hasActiveUploads = uploadingQueue.some((u) => u.status === 'uploading');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || hasActiveUploads) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Please enter a memory title.');
      return;
    }

    if (!dateYMD || isNaN(new Date(`${dateYMD}T00:00:00Z`).getTime())) {
      setErrorMsg('Please choose a valid memory date.');
      return;
    }

    const tagsArray = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      )
    );

    const payload: SaveMemoryPayload = {
      title: cleanTitle,
      description: description.trim(),
      date: new Date(`${dateYMD}T00:00:00.000Z`).toISOString(),
      time: time.trim(),
      location: location.trim(),
      category,
      mediaUrls: mediaItems.map((m) => m.url),
      imageCaptions: mediaItems.map((m) => m.caption.trim()),
      coverUrl: mediaItems[0]?.url || '',
      tags: tagsArray,
    };

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = isEditMode && initialMemory
        ? await memoryService.updateMemory(initialMemory.id, payload)
        : await memoryService.createMemory(payload);

      if (res.success && res.data) {
        onSaved?.(res.data);
        onClose();
      } else {
        setErrorMsg(res.message || 'Could not save memory. Please try again.');
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save memory to database. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="lg"
        title={isEditMode ? 'Edit Memory' : 'Preserve a New Memory'}
        description={
          isEditMode
            ? 'Update story details, date, time, or photographs. Original creation timestamp stays preserved.'
            : 'Add your own story, date, and real photographs from your device or online URL.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Memory Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrorMsg(null);
              }}
              placeholder="Give this memory a title..."
              className="clay-input w-full h-10 px-3 text-xs text-white"
            />
          </div>

          {/* Date & Optional Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA] flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                <span>Date *</span>
              </label>
              <input
                type="date"
                required
                value={dateYMD}
                onChange={(e) => handleDateChange(e.target.value)}
                className="clay-input w-full h-10 px-3 text-xs text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA] flex items-center gap-1">
                <Clock className="h-3 w-3" />
                <span>Time (Optional)</span>
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="clay-input w-full h-10 px-3 text-xs text-white"
              />
            </div>
          </div>

          {/* Category & Location */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA] flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                <span>Category / Type</span>
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as Exclude<MemoryCategory, 'All'>)
                }
                className="clay-input w-full h-10 px-3 text-xs bg-[#0D0D0D] text-white"
              >
                {MEMORY_FORM_CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-[#111111]">
                    {c === 'Special Moments'
                      ? '✨ Special Moments'
                      : c === 'Sad Moments'
                      ? '🌧️ Sad Moments'
                      : c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA] flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                <span>Location (Optional)</span>
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Where did this happen?"
                className="clay-input w-full h-10 px-3 text-xs text-white"
              />
            </div>
          </div>

          {/* Photos & Videos Manager */}
          <div className="rounded-2xl border border-white/10 bg-[#121214] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-white flex items-center gap-1.5">
                <Film className="h-3.5 w-3.5 text-[#AAAAAA]" />
                <span>Photos &amp; Videos ({mediaItems.length})</span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => photoFileInputRef.current?.click()}
                  className="clay-btn clay-btn-primary px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5"
                >
                  <ImageIcon className="h-3 w-3" />
                  <span>Add Photos</span>
                </button>
                <button
                  type="button"
                  onClick={() => videoFileInputRef.current?.click()}
                  className="clay-btn clay-btn-primary px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5"
                >
                  <Video className="h-3 w-3" />
                  <span>Add Videos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsMediaPickerOpen(true)}
                  className="clay-btn clay-btn-secondary px-3 py-1.5 text-[11px] flex items-center gap-1.5"
                >
                  <Images className="h-3 w-3" />
                  <span>From Library</span>
                </button>
              </div>

              <input
                ref={photoFileInputRef}
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={handleMultiFileSelect}
              />
              <input
                ref={videoFileInputRef}
                type="file"
                multiple
                accept="video/*"
                className="hidden"
                onChange={handleMultiFileSelect}
              />
              <input
                ref={replaceFileInputRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={handleReplaceFileSelect}
              />
            </div>

            {/* Online Image or Video URL + Preview */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#666666]" />
                  <input
                    type="url"
                    value={onlineUrlInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOnlineUrlInput(val);
                      if (isValidOnlineUrl(val)) {
                        setOnlinePreviewStatus('loading');
                      } else {
                        setOnlinePreviewStatus('idle');
                      }
                    }}
                    placeholder="Or paste an online photo or video URL (https://...)"
                    className="clay-input w-full h-9 pl-8 pr-3 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddOnlineUrl}
                  disabled={!onlineUrlInput.trim()}
                  className="clay-btn clay-btn-secondary px-3.5 py-2 text-[11px] disabled:opacity-40"
                >
                  Add URL
                </button>
              </div>

              {isValidOnlineUrl(onlineUrlInput) && (
                <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/40 p-2">
                  {isVideoUrl(onlineUrlInput) ? (
                    <video
                      src={onlineUrlInput.trim()}
                      muted
                      playsInline
                      preload="metadata"
                      onLoadedData={() => setOnlinePreviewStatus('valid')}
                      onError={() => setOnlinePreviewStatus('error')}
                      className="h-12 w-12 rounded-lg object-cover border border-white/10 bg-black shrink-0"
                    />
                  ) : (
                    <img
                      src={onlineUrlInput.trim()}
                      alt="Online URL preview"
                      onLoad={() => setOnlinePreviewStatus('valid')}
                      onError={() => setOnlinePreviewStatus('error')}
                      className="h-12 w-12 rounded-lg object-cover border border-white/10 bg-black shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 text-[11px]">
                    {onlinePreviewStatus === 'error' ? (
                      <span className="text-amber-300">
                        Preview could not load — verify the URL points directly to an image or video.
                      </span>
                    ) : onlinePreviewStatus === 'valid' ? (
                      <span className="text-emerald-400">
                        Online {isVideoUrl(onlineUrlInput) ? 'video' : 'image'} preview ready — click &ldquo;Add URL&rdquo; to attach.
                      </span>
                    ) : (
                      <span className="text-[#888888]">
                        Loading online {isVideoUrl(onlineUrlInput) ? 'video' : 'image'} preview...
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Active Device Upload Progress Queue */}
            {uploadingQueue.length > 0 && (
              <div className="space-y-2">
                {uploadingQueue.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-black/50 p-2.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[#E5E5E5] flex items-center gap-1.5">
                        {item.status === 'uploading' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-white shrink-0" />
                        )}
                        <span className="truncate">{item.fileName}</span>
                      </span>
                      {item.status === 'uploading' ? (
                        <span className="font-mono text-[11px] text-[#AAAAAA]">
                          {item.progress}%
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setUploadingQueue((prev) => prev.filter((u) => u.id !== item.id))
                          }
                          className="text-[11px] font-mono text-rose-300 hover:text-white"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                    {item.status === 'uploading' ? (
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-white transition-all duration-200"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    ) : (
                      <p className="text-[11px] text-rose-300">{item.error}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Attached Photos & Videos with Captions, Replace, Cover & Remove */}
            {mediaItems.length > 0 && (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {mediaItems.map((item, idx) => {
                  const resolvedItemUrl = ApiClient.resolveAssetUrl(item.url);
                  const itemIsVideo = isVideoUrl(resolvedItemUrl);
                  return (
                  <div
                    key={`${item.url}-${idx}`}
                    className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0A0A0C] p-2.5"
                  >
                    <div className="relative h-16 w-16 shrink-0 rounded-lg overflow-hidden border border-white/10 bg-black">
                      {itemIsVideo ? (
                        <>
                          <video
                            src={resolvedItemUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/80 text-white">
                            <Play className="h-2.5 w-2.5 fill-white" />
                          </span>
                        </>
                      ) : (
                        <img
                          src={resolvedItemUrl}
                          alt={`Memory photo ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {idx === 0 && (
                        <span className="absolute bottom-0.5 left-0.5 rounded bg-black/80 px-1 py-0.5 text-[9px] font-mono text-white">
                          Cover
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => handleCaptionChange(idx, e.target.value)}
                        placeholder={`Optional caption for ${itemIsVideo ? 'video' : 'photo'} ${idx + 1}...`}
                        className="clay-input w-full h-8 px-2.5 text-[11px] text-white"
                      />

                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMakeCover(idx)}
                            className="inline-flex items-center gap-1 text-[#AAAAAA] hover:text-white transition-colors"
                          >
                            <Star className="h-3 w-3" />
                            <span>Set Cover</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            replaceTargetIdxRef.current = idx;
                            replaceFileInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1 text-[#AAAAAA] hover:text-white transition-colors"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Replace</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveMedia(idx)}
                          className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 transition-colors ml-auto"
                        >
                          <X className="h-3 w-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Story / Description */}
          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Story / Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write the story of this moment in your own words..."
              rows={4}
              className="clay-input w-full p-3 text-xs text-white leading-relaxed"
            />
          </div>

          {/* Tags */}
          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA] flex items-center gap-1">
              <Tag className="h-3 w-3" />
              <span>Tags (comma separated, optional)</span>
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="e.g. Date Night, Anniversary, Us"
              className="clay-input w-full h-10 px-3 text-xs text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="clay-btn clay-btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || hasActiveUploads}
              className="clay-btn clay-btn-primary px-5 py-2 text-xs font-medium disabled:opacity-50"
            >
              {hasActiveUploads
                ? 'Uploading Media...'
                : isSubmitting
                ? isEditMode
                  ? 'Updating...'
                  : 'Saving...'
                : isEditMode
                ? 'Update Memory'
                : 'Save Memory'}
            </button>
          </div>
        </form>
      </Modal>

      <MediaPickerModal
        isOpen={isMediaPickerOpen}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={handleSelectFromLibrary}
        multiple
        defaultCategory="memories"
        title="Choose from Our Media Library"
        description="Select one or more photos or videos from persistent storage"
      />
    </>
  );
}
