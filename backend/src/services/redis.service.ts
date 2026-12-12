import { Redis } from '@upstash/redis';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const DEFAULT_TIMEOUT_MS = 2500;

export interface RedisHealthStatus {
  configured: boolean;
  connected: boolean;
  status: 'connected' | 'not_configured' | 'disconnected';
  hits: number;
  misses: number;
  latencyMs?: number;
}

class RedisService {
  private client: Redis | null = null;
  private configured = false;
  private connected = false;
  private hits = 0;
  private misses = 0;
  private readonly namespace: string;

  constructor() {
    this.namespace = `${env.REDIS_KEY_PREFIX}:${env.NODE_ENV}`;
    this.initialize();
  }

  private initialize(): void {
    const url = (env.UPSTASH_REDIS_REST_URL || '').trim();
    const token = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();

    if (!url || !token) {
      this.configured = false;
      this.connected = false;
      logger.info('ℹ️ Upstash Redis not configured; running with MongoDB-only fallback.');
      return;
    }

    try {
      this.client = new Redis({ url, token });
      this.configured = true;
      this.connected = true;
      logger.info('✅ Upstash Redis client initialized.');
    } catch (err: unknown) {
      this.configured = true;
      this.connected = false;
      const msg = err instanceof Error ? err.message : 'Initialization error';
      logger.warn(`⚠️ Failed to initialize Upstash Redis client: ${msg}`);
    }
  }

  public isConfigured(): boolean {
    return this.configured && this.client !== null;
  }

  public key(...parts: string[]): string {
    return [this.namespace, ...parts.map((p) => String(p).trim())].join(':');
  }

  public userKey(userId: string, ...parts: string[]): string {
    return this.key('user', userId, ...parts);
  }

  public getCoupleUserIds(couple: any, fallbackUserId?: string): string[] {
    if (!couple) return fallbackUserId ? [fallbackUserId] : [];
    const p1 = (couple.partner1Id?._id || couple.partner1Id || couple.partner1?._id || couple.partner1 || '').toString();
    const p2 = (couple.partner2Id?._id || couple.partner2Id || couple.partner2?._id || couple.partner2 || '').toString();
    return Array.from(new Set([p1, p2, fallbackUserId || ''].filter(Boolean)));
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
    let timer: NodeJS.Timeout | null = null;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Redis operation timed out')), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  public async get<T = string>(key: string): Promise<T | null> {
    if (!this.client) return null;
    try {
      const value = await this.withTimeout(this.client.get<T>(key));
      this.connected = true;
      if (value === null || value === undefined) {
        this.misses++;
        return null;
      }
      this.hits++;
      return value;
    } catch (err: unknown) {
      this.connected = false;
      const msg = err instanceof Error ? err.message : 'Read error';
      logger.warn(`⚠️ Redis GET failed for key "${key}": ${msg}`);
      return null;
    }
  }

  public async set(key: string, value: unknown, ttlSeconds?: number): Promise<boolean> {
    if (!this.client) return false;
    try {
      if (ttlSeconds && ttlSeconds > 0) {
        await this.withTimeout(this.client.set(key, value, { ex: ttlSeconds }));
      } else {
        await this.withTimeout(this.client.set(key, value));
      }
      this.connected = true;
      return true;
    } catch (err: unknown) {
      this.connected = false;
      const msg = err instanceof Error ? err.message : 'Write error';
      logger.warn(`⚠️ Redis SET failed for key "${key}": ${msg}`);
      return false;
    }
  }

  public async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get<unknown>(key);
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as T;
      } catch {
        logger.warn(`⚠️ Malformed JSON in Redis for key "${key}", ignoring cached value.`);
        void this.del(key);
        return null;
      }
    }
    return raw as T;
  }

  public async setJson(key: string, value: unknown, ttlSeconds = 60): Promise<boolean> {
    try {
      const serialized = JSON.stringify(value);
      return await this.set(key, serialized, ttlSeconds);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Serialization error';
      logger.warn(`⚠️ Redis JSON serialization failed for key "${key}": ${msg}`);
      return false;
    }
  }

  public async del(key: string): Promise<boolean> {
    if (!this.client) return false;
    try {
      await this.withTimeout(this.client.del(key));
      this.connected = true;
      return true;
    } catch (err: unknown) {
      this.connected = false;
      const msg = err instanceof Error ? err.message : 'Delete error';
      logger.warn(`⚠️ Redis DEL failed for key "${key}": ${msg}`);
      return false;
    }
  }

  public async delMany(keys: string[]): Promise<boolean> {
    const unique = Array.from(new Set(keys.filter(Boolean)));
    if (!this.client || unique.length === 0) return false;
    try {
      await this.withTimeout(this.client.del(...unique));
      this.connected = true;
      return true;
    } catch (err: unknown) {
      this.connected = false;
      const msg = err instanceof Error ? err.message : 'Bulk delete error';
      logger.warn(`⚠️ Redis DEL many failed: ${msg}`);
      return false;
    }
  }

  public async exists(key: string): Promise<boolean> {
    if (!this.client) return false;
    try {
      const count = await this.withTimeout(this.client.exists(key));
      this.connected = true;
      return count > 0;
    } catch {
      this.connected = false;
      return false;
    }
  }

  public async expire(key: string, ttlSeconds: number): Promise<boolean> {
    if (!this.client) return false;
    try {
      const res = await this.withTimeout(this.client.expire(key, ttlSeconds));
      this.connected = true;
      return res === 1;
    } catch {
      this.connected = false;
      return false;
    }
  }

  public async incr(key: string): Promise<number | null> {
    if (!this.client) return null;
    try {
      const val = await this.withTimeout(this.client.incr(key));
      this.connected = true;
      return val;
    } catch {
      this.connected = false;
      return null;
    }
  }

  public getStats(): { hits: number; misses: number } {
    return { hits: this.hits, misses: this.misses };
  }

  public resetStats(): void {
    this.hits = 0;
    this.misses = 0;
  }

  public async healthCheck(): Promise<RedisHealthStatus> {
    if (!this.configured || !this.client) {
      return {
        configured: false,
        connected: false,
        status: 'not_configured',
        hits: this.hits,
        misses: this.misses,
      };
    }

    const start = Date.now();
    try {
      const pong = await this.withTimeout(this.client.ping(), 2000);
      const ok = pong === 'PONG';
      this.connected = ok;
      return {
        configured: true,
        connected: ok,
        status: ok ? 'connected' : 'disconnected',
        hits: this.hits,
        misses: this.misses,
        latencyMs: Date.now() - start,
      };
    } catch {
      this.connected = false;
      return {
        configured: true,
        connected: false,
        status: 'disconnected',
        hits: this.hits,
        misses: this.misses,
      };
    }
  }
}

export const redisService = new RedisService();
export { RedisService };
