/// <reference path="../../declarations.d.ts" />
/// <reference path="../declarations.d.ts" />
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { requireDeshAdmin } from '../src/middleware/authorize';

describe('Our Memories — Permissions & Validation', () => {
  const app = createApp();

  it('rejects unauthenticated access to all memory endpoints with 401', async () => {
    const resGet = await request(app).get('/api/v1/memories');
    expect(resGet.status).toBe(401);

    const resPost = await request(app)
      .post('/api/v1/memories')
      .send({ title: 'Test', date: '2026-10-01' });
    expect(resPost.status).toBe(401);

    const fakeId = new mongoose.Types.ObjectId().toString();
    const resPatch = await request(app)
      .patch(`/api/v1/memories/${fakeId}`)
      .send({ title: 'Updated' });
    expect(resPatch.status).toBe(401);

    const resDelete = await request(app).delete(`/api/v1/memories/${fakeId}`);
    expect(resDelete.status).toBe(401);
  });

  it('enforces Desh-only permissions via requireDeshAdmin and blocks Ray with 403', () => {
    const deshId = new mongoose.Types.ObjectId();
    const rayId = new mongoose.Types.ObjectId();
    const coupleObj = {
      id: new mongoose.Types.ObjectId().toString(),
      _id: new mongoose.Types.ObjectId(),
      partner1Id: deshId,
      partner2Id: rayId,
      anniversaryDate: '2026-09-27T00:00:00.000Z',
      relationshipStartDate: '2026-09-27T00:00:00.000Z',
      theme: 'dark' as const,
      customTitle: 'Ray',
      soundEnabled: true,
      privacyPinEnabled: false,
    };

    const makeRes = () => {
      const res: any = {
        statusCode: 200,
        body: null,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        json(payload: any) {
          this.body = payload;
          return this;
        },
      };
      return res;
    };

    const deshNext = vi.fn();
    requireDeshAdmin(
      {
        user: { id: deshId.toString(), _id: deshId, name: 'Desh', role: 'partner1' } as any,
        couple: coupleObj,
      } as any,
      makeRes(),
      deshNext
    );
    expect(deshNext).toHaveBeenCalledTimes(1);

    const rayNext = vi.fn();
    const rayRes = makeRes();
    requireDeshAdmin(
      {
        user: { id: rayId.toString(), _id: rayId, name: 'Ray', role: 'partner2' } as any,
        couple: coupleObj,
      } as any,
      rayRes,
      rayNext
    );
    expect(rayNext).not.toHaveBeenCalled();
    expect(rayRes.statusCode).toBe(403);
    expect(rayRes.body?.error?.code).toBe('FORBIDDEN');
  });
});
