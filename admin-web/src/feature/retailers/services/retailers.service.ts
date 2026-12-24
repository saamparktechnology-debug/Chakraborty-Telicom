import { apiRequest } from '@/lib/api';
import {
  RetailerShop,
  DseOption,
  OnboardRetailerPayload,
  UpdateRetailerPayload,
  CollectDuePayload,
  LedgerPassbookEntry,
} from '../types/types';

export const retailersService = {
  async listRetailers(directOnly = false): Promise<RetailerShop[]> {
    const query = directOnly ? '?directOnly=true' : '';
    const res = await apiRequest<{ success: boolean; retailers: RetailerShop[] }>(
      `/users/retailers${query}`
    );
    return res.retailers;
  },

  async listDses(): Promise<DseOption[]> {
    const res = await apiRequest<{ success: boolean; dses: DseOption[] }>('/users/dse');
    return res.dses || [];
  },

  async onboardRetailer(payload: OnboardRetailerPayload): Promise<RetailerShop> {
    const res = await apiRequest<{ success: boolean; user: RetailerShop }>('/users/onboard', {
      method: 'POST',
      body: JSON.stringify({ ...payload, role: 'RETAILER' }),
    });
    return { ...res.user, currentDue: '0.00' };
  },

  async updateRetailer(retailerId: string, payload: UpdateRetailerPayload): Promise<RetailerShop> {
    const res = await apiRequest<{ success: boolean; user: RetailerShop }>(`/users/${retailerId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.user;
  },

  async collectStandaloneDue(payload: CollectDuePayload): Promise<{ currentDue: string }> {
    return await apiRequest<{ success: boolean; currentDue: string }>(
      '/retailer-orders/collect-due',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async getPassbook(retailerId: string): Promise<{
    currentDue: string;
    ledger: LedgerPassbookEntry[];
  }> {
    return await apiRequest<{
      success: boolean;
      currentDue: string;
      ledger: LedgerPassbookEntry[];
    }>(`/retailer-orders/retailer/${retailerId}`);
  },
};
