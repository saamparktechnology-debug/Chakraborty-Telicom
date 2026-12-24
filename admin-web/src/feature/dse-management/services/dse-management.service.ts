import { apiRequest } from '@/lib/api';
import {
  CreateDsePayload,
  DseExecutive,
  DseProfileResponse,
  UpdateDsePayload,
} from '../types/types';

export const dseManagementService = {
  async getDseList(): Promise<DseExecutive[]> {
    const res = await apiRequest<{ success: boolean; dses: DseExecutive[] }>('/users/dse');
    return res.dses;
  },

  async createDse(payload: CreateDsePayload): Promise<{ id: string; name: string; phone: string }> {
    const res = await apiRequest<{
      success: boolean;
      user: { id: string; name: string; phone: string };
    }>('/users/onboard', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.user;
  },

  async updateDse(
    dseId: string,
    payload: UpdateDsePayload,
  ): Promise<{ id: string; name: string; phone: string }> {
    const res = await apiRequest<{
      success: boolean;
      user: { id: string; name: string; phone: string };
    }>(`/users/${dseId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.user;
  },

  async updateDseStatus(
    dseId: string,
    isActive: boolean,
  ): Promise<{ userId: string; isActive: boolean; message: string }> {
    return await apiRequest<{
      success: boolean;
      userId: string;
      isActive: boolean;
      message: string;
    }>(`/users/${dseId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },

  async getDseProfile(dseId: string, date?: string): Promise<DseProfileResponse> {
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    return await apiRequest<DseProfileResponse & { success: boolean }>(
      `/stock/dse-profile/${dseId}${query}`,
    );
  },
};
