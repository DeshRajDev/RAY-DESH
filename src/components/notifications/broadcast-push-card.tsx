'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Megaphone, Send, Trash2, Users } from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { notificationService } from '@/services/notification.service';
import { mediaService } from '@/services/media.service';

export function BroadcastPushCard() {
  const { user } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('/dashboard');
  const [isUploading, setIsUploading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [stats, setStats] = useState<{ totalDevices: number; uniqueUsers: number; pushConfigured: boolean } | null>(null);

  const isDesh = user?.role === 'partner1';

  const refreshStats = async () => {
    try {
      const res = await notificationService.getBroadcastStats();
      setStats(res);
    } catch {
      // Ignore stats error
    }
  };

  useEffect(() => {
    if (isDesh) {
      void refreshStats();
    }
  }, [isDesh]);

  // Strictly visible on Desh's side only
  if (!isDesh) {
    return null;
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setStatusMessage(null);
    try {
      const res = await mediaService.uploadMultiple([file], {
        categories: ['moments'],
      });
      if (res.uploaded && res.uploaded.length > 0 && res.uploaded[0].url) {
        setImageUrl(res.uploaded[0].url);
      } else {
        setStatusMessage({ type: 'error', text: 'Image upload failed.' });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Image upload failed.' });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setStatusMessage({ type: 'error', text: 'Please enter both a title and notification content.' });
      return;
    }

    setIsSending(true);
    setStatusMessage(null);
    try {
      const res = await notificationService.sendBroadcastNotification({
        title: title.trim(),
        body: body.trim(),
        imageUrl: imageUrl.trim() || undefined,
        url: targetUrl,
      });

      setStatusMessage({
        type: 'success',
        text: `Pushed to ${res.pushSent}/${res.subscribersTargeted} device(s) • ${res.inAppCreated} in-app notification(s) created.`,
      });
      setTitle('');
      setBody('');
      setImageUrl('');
      void refreshStats();
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to push notification.' });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      id="broadcast"
      className="clay-card p-6 rounded-3xl border border-white/15 bg-[#0F0F0F] space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg text-white flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-white" />
            <span>Push Notification Broadcast (Desh Only)</span>
          </h3>
          <p className="text-xs text-[#888888] font-light mt-0.5">
            Send a custom web &amp; app push notification with optional image to everyone who installed Ray or enabled notifications.
          </p>
        </div>

        {stats && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[#CCCCCC]">
            <Users className="h-3.5 w-3.5" />
            <span>
              {stats.totalDevices} device{stats.totalDevices === 1 ? '' : 's'} ({stats.uniqueUsers} user{stats.uniqueUsers === 1 ? '' : 's'})
            </span>
          </span>
        )}
      </div>

      <form onSubmit={handleSendBroadcast} className="space-y-4">
        <div>
          <label className="block text-xs font-mono uppercase tracking-wider text-[#888888] mb-1.5">
            Notification Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="e.g. Desh 🧿"
            className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white placeholder-[#555555] focus:border-white/30 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-mono uppercase tracking-wider text-[#888888] mb-1.5">
            Notification Content
          </label>
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            placeholder="Write the message to push..."
            className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white placeholder-[#555555] focus:border-white/30 focus:outline-none resize-y"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-[#888888] mb-1.5">
              Image URL (Optional)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or /Wishes/Rays-wish.png"
                className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-xs text-white placeholder-[#555555] focus:border-white/30 focus:outline-none"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                title="Upload image"
                className="shrink-0 flex h-10 items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3 text-xs text-white hover:bg-white/20 transition-colors disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4" />
                <span>{isUploading ? 'Uploading...' : 'Upload'}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-[#888888] mb-1.5">
              Open Page On Tap
            </label>
            <select
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-xs text-white focus:border-white/30 focus:outline-none"
            >
              <option value="/dashboard">Home (/dashboard)</option>
              <option value="/wishes">11:11 Wishes (/wishes)</option>
              <option value="/chat">Chat (/chat)</option>
              <option value="/memories">Memories (/memories)</option>
            </select>
          </div>
        </div>

        {imageUrl && (
          <div className="relative rounded-2xl border border-white/10 bg-black/60 p-2 flex items-center justify-between gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Notification preview"
              className="h-16 w-24 rounded-xl object-cover border border-white/10"
            />
            <span className="text-[11px] font-mono text-[#AAAAAA] truncate flex-1">
              {imageUrl}
            </span>
            <button
              type="button"
              onClick={() => setImageUrl('')}
              className="p-2 rounded-full text-red-400 hover:bg-red-500/10 transition-colors"
              title="Remove image"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}

        {statusMessage && (
          <p
            className={`text-xs font-mono rounded-xl px-3 py-2 border ${
              statusMessage.type === 'success'
                ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                : 'text-red-300 bg-red-500/10 border-red-500/20'
            }`}
          >
            {statusMessage.text}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSending || isUploading}
            className="clay-btn clay-btn-primary px-5 py-2.5 text-xs font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{isSending ? 'Pushing...' : 'Push Notification to All Users'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
