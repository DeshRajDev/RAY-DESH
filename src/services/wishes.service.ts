import { ApiClient } from './api/client';

export type WishScheduleType = 'morning' | 'night';

export interface WishSender {
  id: string;
  name: string;
  avatar?: string;
  role: string;
}

export interface WishItem {
  id: string;
  coupleId: string;
  senderId: string;
  sender?: WishSender;
  senderRole: 'partner1' | 'partner2';
  date: string; // YYYY-MM-DD in Asia/Kolkata
  scheduleType: WishScheduleType;
  scheduledTime: '11:11 AM' | '11:11 PM';
  scheduledAt: string;
  sequenceOrder: number;
  content: string;
  imageUrl: string;
  idempotencyKey: string;
  source: 'historical-oct-dec' | 'historical-dec-13-16' | 'scheduled-cron';
  createdAt: string;
  updatedAt: string;
}

export interface WishesListData {
  wishes: WishItem[];
  total: number;
  morningCount: number;
  nightCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

class WishesService {
  public async getWishes(params: {
    scheduleType?: 'all' | WishScheduleType;
    date?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<{ success: boolean; data?: WishesListData; message?: string }> {
    try {
      const queryParams: Record<string, string | number> = {
        scheduleType: params.scheduleType || 'all',
        page: params.page || 1,
        limit: params.limit || 20,
      };
      if (params.date) {
        queryParams.date = params.date;
      }

      const res = await ApiClient.getInstance().get<{
        success: boolean;
        data: WishesListData;
        message?: string;
      }>('/wishes', {
        params: queryParams,
      });

      if (res && res.success && res.data) {
        return { success: true, data: res.data };
      }

      return { success: false, message: res?.message || 'Failed to load wishes' };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Failed to load wishes',
      };
    }
  }
}

export const wishesService = new WishesService();
