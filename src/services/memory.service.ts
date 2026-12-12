import { Memory, MemoryCategory, MemoryComment, ApiResponse } from '@/types';
import { ApiClient } from './api/client';

const MEMORIES_STORAGE_KEY = 'sanctuary_memories_v4';
const MEMORIES_SYNC_CHANNEL = 'sanctuary_memories_sync_v4';

export interface SaveMemoryPayload {
  title: string;
  description: string;
  date: string;
  time?: string;
  location?: string;
  category: Exclude<MemoryCategory, 'All'>;
  mediaUrls: string[];
  imageCaptions?: string[];
  coverUrl: string;
  tags: string[];
  isFavorite?: boolean;
  addedById?: string;
}

function isPersistentMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(blob:|data:)/i.test(trimmed)) return false;
  return /^https?:\/\/.+/i.test(trimmed) || trimmed.startsWith('/uploads/');
}

class MemoryService {
  private memories: Memory[] = [];
  private listeners: ((memories: Memory[]) => void)[] = [];
  private channel: BroadcastChannel | null = null;

  constructor() {
    this.loadMemories();

    if (typeof window !== 'undefined') {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.channel = new BroadcastChannel(MEMORIES_SYNC_CHANNEL);
          this.channel.onmessage = () => {
            this.loadMemories();
            this.notify(false);
          };
        } catch {
          // ignore
        }
      }

      window.addEventListener('storage', (e) => {
        if (e.key === MEMORIES_STORAGE_KEY) {
          this.loadMemories();
          this.notify(false);
        }
      });
    }
  }

  private formatMemory(item: any): Memory {
    const rawUrls = Array.isArray(item.mediaUrls) ? item.mediaUrls.filter(Boolean) : [];
    const mediaUrls = rawUrls.map((u: any) => String(u).trim()).filter(Boolean);
    const coverUrl = String(item.coverUrl || mediaUrls[0] || '').trim();
    const imageCaptions = Array.isArray(item.imageCaptions)
      ? item.imageCaptions.map((c: any) => String(c || ''))
      : [];

    const comments: MemoryComment[] = Array.isArray(item.comments)
      ? item.comments.map((c: any, idx: number) => ({
          id: c.id || c._id || `mcomm_${idx}_${Date.now()}`,
          userId: String(c.userId || ''),
          userName: c.userName || 'Partner',
          userAvatar: c.userAvatar || '',
          text: c.text || '',
          createdAt: c.createdAt || new Date().toISOString(),
        }))
      : [];
    const likedBy: string[] = Array.isArray(item.likedBy)
      ? item.likedBy.map((id: any) => String(id))
      : [];

    return {
      id: item.id || item._id,
      title: item.title || '',
      description: item.description || '',
      date: item.date || new Date().toISOString(),
      time: item.time || '',
      location: item.location || '',
      category: item.category || 'Photos',
      mediaUrls: mediaUrls.length > 0 ? mediaUrls : coverUrl ? [coverUrl] : [],
      imageCaptions,
      coverUrl,
      tags: Array.isArray(item.tags) ? item.tags : [],
      isFavorite: !!item.isFavorite,
      addedById: String(item.addedById || 'user_1'),
      likes: typeof item.likes === 'number' ? item.likes : likedBy.length,
      likedBy,
      commentsCount: typeof item.commentsCount === 'number' ? item.commentsCount : comments.length,
      comments,
      createdAt: item.createdAt || new Date().toISOString(),
      updatedAt: item.updatedAt || undefined,
    };
  }

  private sortMemories(list: Memory[]): Memory[] {
    return [...list].sort((a, b) => {
      const dateDiff = (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0);
      if (dateDiff !== 0) return dateDiff;
      return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
    });
  }

  private loadMemories(): void {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(MEMORIES_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            this.memories = this.sortMemories(parsed.map((item) => this.formatMemory(item)));
            return;
          }
        }
      } catch {
        // Fallback to empty until live API loads
      }
    }
    this.memories = [];
  }

  private saveMemories(): void {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify(this.memories));
      } catch {
        // Ignore quota errors
      }
    }
  }

  private validateUrlsBeforeSave(urls: string[], coverUrl?: string) {
    for (const url of [...urls, ...(coverUrl ? [coverUrl] : [])]) {
      if (url && !isPersistentMediaUrl(url)) {
        throw new Error(
          'One or more images use a temporary browser URL. Please wait for uploads to finish or provide a valid https:// image URL.'
        );
      }
    }
  }

  public getCachedMemories(category?: MemoryCategory): Memory[] {
    if (!category || category === 'All') return [...this.memories];
    return this.memories.filter((m) => m.category === category);
  }

  public async getMemories(category?: MemoryCategory): Promise<ApiResponse<Memory[]>> {
    try {
      if (typeof window !== 'undefined') {
        const res = await ApiClient.getInstance().get<{ success: boolean; data: any[] }>(
          '/memories',
          {
            cache: 'no-store',
            params: category && category !== 'All' ? { category } : undefined,
          }
        );

        if (res && res.success && Array.isArray(res.data)) {
          const formatted = this.sortMemories(res.data.map((item) => this.formatMemory(item)));
          if (!category || category === 'All') {
            this.memories = formatted;
            this.saveMemories();
            this.notify(false);
          }
          return { success: true, data: formatted };
        }
      }
    } catch (err) {
      console.warn('[MemoryService] Failed to fetch live memories:', err);
    }

    if (category && category !== 'All') {
      return { success: true, data: this.memories.filter((m) => m.category === category) };
    }
    return { success: true, data: [...this.memories] };
  }

  public async getMemoryById(id: string): Promise<ApiResponse<Memory | null>> {
    try {
      if (typeof window !== 'undefined') {
        const res = await ApiClient.getInstance().get<{ success: boolean; data: any }>(
          `/memories/${id}`,
          { cache: 'no-store' }
        );
        if (res && res.success && res.data) {
          const formatted = this.formatMemory(res.data);
          const idx = this.memories.findIndex((m) => m.id === formatted.id);
          if (idx > -1) {
            this.memories[idx] = formatted;
            this.saveMemories();
            this.notify(false);
          }
          return { success: true, data: formatted };
        }
      }
    } catch {
      // Fallback to cached match if temporarily offline
    }

    const mem = this.memories.find((m) => m.id === id) || null;
    return { success: true, data: mem };
  }

  public async createMemory(payload: SaveMemoryPayload): Promise<ApiResponse<Memory>> {
    this.validateUrlsBeforeSave(payload.mediaUrls || [], payload.coverUrl);

    const res = await ApiClient.getInstance().post<{ success: boolean; data: any; message?: string }>(
      '/memories',
      payload
    );

    if (!res || !res.success || !res.data) {
      throw new Error(res?.message || 'Failed to save memory to database.');
    }

    const createdMemory = this.formatMemory(res.data);
    this.memories = this.sortMemories([
      createdMemory,
      ...this.memories.filter((m) => m.id !== createdMemory.id),
    ]);
    this.saveMemories();
    this.notify();
    return { success: true, data: createdMemory };
  }

  public async updateMemory(
    id: string,
    updates: Partial<SaveMemoryPayload>
  ): Promise<ApiResponse<Memory>> {
    if (updates.mediaUrls || updates.coverUrl) {
      this.validateUrlsBeforeSave(updates.mediaUrls || [], updates.coverUrl);
    }

    const res = await ApiClient.getInstance().patch<{ success: boolean; data: any; message?: string }>(
      `/memories/${id}`,
      updates
    );

    if (!res || !res.success || !res.data) {
      throw new Error(res?.message || 'Failed to update memory in database.');
    }

    const updatedMemory = this.formatMemory(res.data);
    const exists = this.memories.some((m) => m.id === id);
    this.memories = this.sortMemories(
      exists
        ? this.memories.map((m) => (m.id === id ? updatedMemory : m))
        : [updatedMemory, ...this.memories]
    );
    this.saveMemories();
    this.notify();
    return { success: true, data: updatedMemory };
  }

  public async toggleFavorite(id: string): Promise<ApiResponse<Memory>> {
    const idx = this.memories.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Memory not found');
    const prev = this.memories[idx];
    this.memories[idx] = { ...prev, isFavorite: !prev.isFavorite };
    this.saveMemories();
    this.notify();

    try {
      const res = await ApiClient.getInstance().post<{ success: boolean; data: any }>(
        `/memories/${id}/favorite`
      );
      if (res && res.success && res.data) {
        this.memories[idx] = this.formatMemory(res.data);
        this.saveMemories();
        this.notify();
      }
    } catch (err) {
      this.memories[idx] = prev;
      this.saveMemories();
      this.notify();
      throw err;
    }

    return { success: true, data: { ...this.memories[idx] } };
  }

  public async toggleLike(id: string, userId: string): Promise<ApiResponse<Memory>> {
    const idx = this.memories.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Memory not found');

    const prev = this.memories[idx];
    const likedBy = [...(prev.likedBy || [])];
    const existingIdx = likedBy.indexOf(userId);

    let nextLikes = prev.likes || 0;
    if (existingIdx > -1) {
      likedBy.splice(existingIdx, 1);
      nextLikes = Math.max(0, nextLikes - 1);
    } else {
      likedBy.push(userId);
      nextLikes += 1;
    }

    this.memories[idx] = { ...prev, likedBy, likes: nextLikes };
    this.saveMemories();
    this.notify();

    try {
      const res = await ApiClient.getInstance().post<{ success: boolean; data: any }>(
        `/memories/${id}/like`
      );
      if (res && res.success && res.data) {
        this.memories[idx] = this.formatMemory(res.data);
        this.saveMemories();
        this.notify();
      }
    } catch (err) {
      this.memories[idx] = prev;
      this.saveMemories();
      this.notify();
      throw err;
    }

    return { success: true, data: { ...this.memories[idx] } };
  }

  public async addComment(
    id: string,
    comment: Omit<MemoryComment, 'id' | 'createdAt'>
  ): Promise<ApiResponse<Memory>> {
    const idx = this.memories.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Memory not found');

    const prev = this.memories[idx];
    const res = await ApiClient.getInstance().post<{ success: boolean; data: any }>(
      `/memories/${id}/comment`,
      { text: comment.text }
    );

    if (!res || !res.success || !res.data) {
      throw new Error('Failed to post comment.');
    }

    this.memories[idx] = this.formatMemory(res.data);
    this.saveMemories();
    this.notify();
    return { success: true, data: { ...this.memories[idx] } };
  }

  public async deleteMemory(id: string): Promise<ApiResponse<boolean>> {
    const res = await ApiClient.getInstance().delete<{ success: boolean; message?: string }>(
      `/memories/${id}`
    );

    if (!res || !res.success) {
      throw new Error(res?.message || 'Failed to delete memory from database.');
    }

    this.memories = this.memories.filter((m) => m.id !== id);
    this.saveMemories();
    this.notify();
    return { success: true, data: true };
  }

  public subscribe(listener: (memories: Memory[]) => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify(broadcast: boolean = true) {
    this.listeners.forEach((l) => l([...this.memories]));
    if (broadcast && this.channel) {
      try {
        this.channel.postMessage({ type: 'MEMORIES_UPDATED', ts: Date.now() });
      } catch {
        // ignore
      }
    }
  }
}

export const memoryService = new MemoryService();
