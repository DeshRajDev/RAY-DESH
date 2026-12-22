'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Megaphone, Pencil, Send, Smartphone, Trash2, Users, X } from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { notificationService } from '@/services/notification.service';
import { mediaService } from '@/services/media.service';

interface SubscribedDevice {
  id: string;
  userId: string;
  userName: string;
  role: string;
  userAgent: string;
  deviceName?: string;
  endpointHost: string;
  createdAt: string;
  updatedAt: string;
}

function getFriendlyDeviceName(dev: SubscribedDevice): string {
  if (dev.deviceName && dev.deviceName.trim()) {
    return dev.deviceName.trim();
  }
  const ua = dev.userAgent || '';
  if (ua.includes('Pixel 10')) {
    return 'Laptop Simulator (Pixel 10)';
  }
  if (ua.includes('Android')) {
    const chromeMatch = ua.match(/Chrome\/([\d.]+)/);
    const chromeVer = chromeMatch ? `Chrome ${chromeMatch[1].split('.')[0]}` : 'Android';
    return `${dev.userName}'s Android (${chromeVer})`;
  }
  if (ua.includes('iPhone') || ua.includes('iPad')) {
    return `${dev.userName}'s iPhone/iPad`;
  }
  if (ua.includes('Windows') || ua.includes('Macintosh')) {
    return `${dev.userName}'s Laptop/PC`;
  }
  return `${dev.userName}'s Device`;
}

function formatIST(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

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
  const [stats, setStats] = useState<{
    totalDevices: number;
    uniqueUsers: number;
    pushConfigured: boolean;
    devices: SubscribedDevice[];
  } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const isDesh = user?.role === 'partner1';

  const refreshStats = async () => {
    try {
      const res = await notificationService.getBroadcastStats();
      setStats(res);
      setSelectedIds(res.devices.map((d) => d.id));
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

  const toggleDevice = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveRename = async (id: string) => {
    try {
      await notificationService.renameBroadcastSubscription(id, editingName.trim());
      setEditingId(null);
      setEditingName('');
      await refreshStats();
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to rename device.' });
    }
  };

  const handleRemoveDevice = async (id: string) => {
    setRemovingId(id);
    setStatusMessage(null);
    try {
      await notificationService.deleteBroadcastSubscription(id);
      await refreshStats();
      setStatusMessage({ type: 'success', text: 'Device removed from push notifications.' });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to remove device.' });
    } finally {
      setRemovingId(null);
    }
  };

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

  const sendPush = async (sendToAll: boolean) => {
    if (!title.trim() || !body.trim()) {
      setStatusMessage({ type: 'error', text: 'Please enter both a title and notification content.' });
      return;
    }
    if (!sendToAll && stats && stats.devices.length > 0 && selectedIds.length === 0) {
      setStatusMessage({ type: 'error', text: 'Select at least one device, or tap "Send to All Users".' });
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
        subscriptionIds: sendToAll ? undefined : selectedIds,
      });

      if (res.pushSent > 0) {
        setStatusMessage({
          type: 'success',
          text: `Pushed to ${res.pushSent}/${res.subscribersTargeted} device(s) • ${res.inAppCreated} in-app notification(s) created.${
            res.pushFailed > 0 ? ` (${res.pushFailed} failed)` : ''
          }`,
        });
        setTitle('');
        setBody('');
        setImageUrl('');
      } else {
        const firstErr = res.errors && res.errors[0];
        const reason = firstErr
          ? `Reason: ${firstErr.statusCode ? `[${firstErr.statusCode}] ` : ''}${firstErr.message}`
          : 'No active push subscription succeeded (check VAPID keys or re-sync notifications on device).';
        setStatusMessage({
          type: 'error',
          text: `Push failed on all ${res.subscribersTargeted} targeted device(s). ${reason}`,
        });
      }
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
            Name devices, choose who receives it, or push to all installed Ray App users.
          </p>
        </div>

        {stats && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[#CCCCCC]">
            <Users className="h-3.5 w-3.5" />
            <span>
              {selectedIds.length}/{stats.totalDevices} selected ({stats.uniqueUsers} user{stats.uniqueUsers === 1 ? '' : 's'})
            </span>
          </span>
        )}
      </div>

      {/* Subscribed Devices List */}
      {stats && stats.devices.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#AAAAAA]">
              Subscribed Devices
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setSelectedIds(stats.devices.map((d) => d.id))}
                className="text-white/80 hover:text-white underline"
              >
                All
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(stats.devices.filter((d) => d.role === 'partner2').map((d) => d.id))
                }
                className="text-white/80 hover:text-white underline"
              >
                Only Ray
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(stats.devices.filter((d) => d.role === 'partner1').map((d) => d.id))
                }
                className="text-white/80 hover:text-white underline"
              >
                Only Desh
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-white/60 hover:text-white underline"
              >
                None
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {stats.devices.map((dev) => {
              const checked = selectedIds.includes(dev.id);
              const friendlyName = getFriendlyDeviceName(dev);
              const isEditing = editingId === dev.id;

              return (
                <div
                  key={dev.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#141414] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      aria-label={`Select ${friendlyName}`}
                      checked={checked}
                      onChange={() => toggleDevice(dev.id)}
                      className="h-4 w-4 rounded border-white/30 bg-black accent-white shrink-0 cursor-pointer"
                    />
                    <Smartphone className="h-4 w-4 text-[#AAAAAA] shrink-0" />
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            placeholder="e.g. Ray's Redmi 12R"
                            maxLength={80}
                            className="w-full rounded-lg border border-white/25 bg-black px-2 py-1 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(dev.id)}
                            title="Save name"
                            className="p-1 rounded-md text-emerald-400 hover:bg-emerald-500/15"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingName('');
                            }}
                            title="Cancel"
                            className="p-1 rounded-md text-[#888888] hover:bg-white/10"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs font-medium text-white truncate">
                          {friendlyName}{' '}
                          <span className="text-[#888888] font-mono">
                            ({dev.userName} · {dev.role})
                          </span>
                        </p>
                      )}
                      <p className="text-[11px] font-mono text-[#999999] truncate">
                        Added: {formatIST(dev.createdAt)} • Active: {formatIST(dev.updatedAt)} IST
                      </p>
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(dev.id);
                          setEditingName(dev.deviceName || friendlyName);
                        }}
                        title="Rename device"
                        className="p-1.5 rounded-lg text-[#AAAAAA] hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={removingId === dev.id}
                        onClick={() => void handleRemoveDevice(dev.id)}
                        title="Remove this device"
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-4">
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

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={isSending || isUploading}
            onClick={() => void sendPush(false)}
            className="clay-btn clay-btn-primary w-full sm:w-auto justify-center px-5 py-2.5 text-xs font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{isSending ? 'Pushing...' : `Send to Selected (${selectedIds.length})`}</span>
          </button>

          <button
            type="button"
            disabled={isSending || isUploading}
            onClick={() => void sendPush(true)}
            className="clay-btn clay-btn-secondary w-full sm:w-auto justify-center px-5 py-2.5 text-xs font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Send to All Users</span>
          </button>
        </div>
      </div>
    </div>
  );
}
