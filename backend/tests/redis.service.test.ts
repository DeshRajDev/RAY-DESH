import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { RedisService, redisService } from '../src/services/redis.service';

describe('RedisService (Non-Destructive & Graceful Fallback)', () => {
  beforeEach(() => {
    redisService.resetStats();
  });

  it('starts safely without Redis configured and reports not_configured in healthCheck', async () => {
    const svc = new RedisService();
    if (!svc.isConfigured()) {
      const health = await svc.healthCheck();
      expect(health.configured).toBe(false);
      expect(health.connected).toBe(false);
      expect(health.status).toBe('not_configured');
      expect(await svc.get('nonexistent')).toBeNull();
      expect(await svc.set('k', 'v', 10)).toBe(false);
      expect(await svc.del('k')).toBe(false);
      expect(await svc.exists('k')).toBe(false);
    }
  });

  it('generates environment-prefixed, user-isolated cache keys', () => {
    const k1 = redisService.userKey('user_1', 'memories', 'All');
    const k2 = redisService.userKey('user_2', 'memories', 'All');
    expect(k1).not.toBe(k2);
    expect(k1).toContain(':user:user_1:memories:All');
    expect(k2).toContain(':user:user_2:memories:All');

    const coupleIds = redisService.getCoupleUserIds({
      partner1Id: '6ad5228158634ec577ea3c5c',
      partner2Id: '6ad5228158634ec577ea3c61',
    });
    expect(coupleIds).toEqual([
      '6ad5228158634ec577ea3c5c',
      '6ad5228158634ec577ea3c61',
    ]);
  });

  it('supports setJson, getJson, TTL, del, delMany, incr, and hit/miss stats with mock store', async () => {
    const store = new Map<string, { value: any; expiresAt?: number }>();
    const svc = new RedisService();
    (svc as any).configured = true;
    (svc as any).connected = true;
    (svc as any).client = {
      get: async (k: string) => {
        const entry = store.get(k);
        if (!entry) return null;
        if (entry.expiresAt && Date.now() > entry.expiresAt) {
          store.delete(k);
          return null;
        }
        return entry.value;
      },
      set: async (k: string, v: any, opts?: { ex?: number }) => {
        store.set(k, {
          value: v,
          expiresAt: opts?.ex ? Date.now() + opts.ex * 1000 : undefined,
        });
        return 'OK';
      },
      del: async (...keys: string[]) => {
        let count = 0;
        for (const k of keys) if (store.delete(k)) count++;
        return count;
      },
      exists: async (k: string) => (store.has(k) ? 1 : 0),
      expire: async (k: string, ttl: number) => {
        const entry = store.get(k);
        if (!entry) return 0;
        entry.expiresAt = Date.now() + ttl * 1000;
        return 1;
      },
      incr: async (k: string) => {
        const next = Number(store.get(k)?.value || 0) + 1;
        store.set(k, { value: next });
        return next;
      },
      ping: async () => 'PONG',
    };

    const key = svc.userKey('u1', 'trips', 'all');
    expect(await svc.getJson(key)).toBeNull(); // miss 1
    await svc.setJson(key, [{ id: 't1', title: 'Kamrunag' }], 60);
    expect(await svc.exists(key)).toBe(true);
    const hit = await svc.getJson<{ id: string; title: string }[]>(key); // hit 1
    expect(hit).toEqual([{ id: 't1', title: 'Kamrunag' }]);

    // Malformed JSON is safely discarded
    store.set('bad_json', { value: '{broken' });
    expect(await svc.getJson('bad_json')).toBeNull();
    expect(store.has('bad_json')).toBe(false);

    // Targeted invalidation
    await svc.delMany([key]);
    expect(await svc.getJson(key)).toBeNull();

    expect(await svc.incr('counter')).toBe(1);
    expect(await svc.incr('counter')).toBe(2);

    const health = await svc.healthCheck();
    expect(health.connected).toBe(true);
    expect(health.hits).toBe(2); // hit on key + raw read on bad_json
    expect(health.misses).toBe(2); // initial miss + post-del miss
  });

  it('falls back gracefully when Redis client throws/disconnects', async () => {
    const svc = new RedisService();
    (svc as any).configured = true;
    (svc as any).connected = true;
    (svc as any).client = {
      get: async () => { throw new Error('Connection refused'); },
      set: async () => { throw new Error('Connection refused'); },
      del: async () => { throw new Error('Connection refused'); },
      ping: async () => { throw new Error('Connection refused'); },
    };

    expect(await svc.getJson('any_key')).toBeNull();
    expect(await svc.setJson('any_key', { ok: true }, 60)).toBe(false);
    expect(await svc.del('any_key')).toBe(false);
    const health = await svc.healthCheck();
    expect(health.status).toBe('disconnected');
  });

  it('GET /health returns 200 with redis status even when unconfigured', async () => {
    const app = createApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.redis).toBeDefined();
    expect(['connected', 'not_configured', 'disconnected']).toContain(res.body.data.redis.status);
  });
});
