import { ApiResponse, DailyThought, DailyThoughtsCollectionResponse } from '@/types';
import { ApiClient } from './api/client';
import { buildLocalDailyThoughtsFallback } from '@/lib/daily-thoughts';

class DailyThoughtsService {
  public async getTodayThought(): Promise<ApiResponse<DailyThoughtsCollectionResponse>> {
    try {
      if (typeof window !== 'undefined') {
        const res = await ApiClient.getInstance().get<{
          success: boolean;
          data: DailyThoughtsCollectionResponse;
        }>('/daily-thoughts/today');

        if (res && res.success && res.data) {
          return { success: true, data: res.data };
        }
      }
    } catch {
      // Fallback safely to deterministic local IST calculation if backend is unreachable
    }

    const fallback = buildLocalDailyThoughtsFallback();
    return {
      success: true,
      data: {
        journeyStartDate: fallback.journeyStartDate,
        totalDays: fallback.totalDays,
        todayISTDate: fallback.todayISTDate,
        currentDayNumber: fallback.currentDayNumber,
        unlockedCount: fallback.unlockedCount,
        isWaitingForMorningUnlock: fallback.isWaitingForMorningUnlock,
        nextUnlockAt: fallback.nextUnlockAt,
        thought: fallback.thought ?? null,
      },
    };
  }

  public async getAllThoughts(
    includeLocked: boolean = true
  ): Promise<ApiResponse<DailyThoughtsCollectionResponse>> {
    try {
      if (typeof window !== 'undefined') {
        const res = await ApiClient.getInstance().get<{
          success: boolean;
          data: DailyThoughtsCollectionResponse;
        }>('/daily-thoughts', {
          params: { includeLocked: includeLocked ? 'true' : 'false' },
        });

        if (res && res.success && res.data) {
          return { success: true, data: res.data };
        }
      }
    } catch {
      // Fallback safely to deterministic local IST calculation if backend is unreachable
    }

    const fallback = buildLocalDailyThoughtsFallback();
    const thoughts = includeLocked
      ? fallback.thoughts || []
      : (fallback.thoughts || []).filter((t) => t.isPublished);

    return {
      success: true,
      data: {
        journeyStartDate: fallback.journeyStartDate,
        totalDays: fallback.totalDays,
        todayISTDate: fallback.todayISTDate,
        currentDayNumber: fallback.currentDayNumber,
        unlockedCount: fallback.unlockedCount,
        nextUnlockAt: fallback.nextUnlockAt,
        thoughts,
      },
    };
  }

  public async updateThought(
    dayNumber: number,
    payload: { title?: string; quote: string }
  ): Promise<ApiResponse<DailyThought>> {
    const res = await ApiClient.getInstance().patch<{
      success: boolean;
      data: DailyThought;
      message?: string;
    }>(`/daily-thoughts/${dayNumber}`, payload);

    return {
      success: Boolean(res?.success),
      data: res?.data,
      message: res?.message,
    };
  }

  public async createFutureThought(payload: {
    dayNumber: number;
    title?: string;
    quote: string;
  }): Promise<ApiResponse<DailyThought>> {
    const res = await ApiClient.getInstance().post<{
      success: boolean;
      data: DailyThought;
      message?: string;
    }>('/daily-thoughts', payload);

    return {
      success: Boolean(res?.success),
      data: res?.data,
      message: res?.message,
    };
  }
}

export const dailyThoughtsService = new DailyThoughtsService();
