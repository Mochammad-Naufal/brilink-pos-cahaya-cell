import { apiJson } from '../auth/api.ts';

export type FundFlow = 'CASH_IN_ACCOUNT_OUT' | 'ACCOUNT_IN_CASH_OUT';
/** feeAmount = fee luar (jasa agen, tunai dari nasabah); systemFee = fee dalam (admin sistem BRI); commissionPercent = komisi BRI (% dari fee dalam, maks. 2 desimal). */
export interface FeeTier { minAmount: number; maxAmount: number | null; feeAmount: number; systemFee: number; commissionPercent: number }
export interface CommissionOverview {
  accrued: number; settled: number; pending: number;
  settlements: { id: string; amount: number; settledOn: string; note: string | null; accountName: string; createdAt: string }[];
}
export interface ServiceItem {
  id: string; code: string; name: string; fundFlow: FundFlow;
  feeFollowsPrincipalAccount: boolean; isActive: boolean; tiers: FeeTier[];
}
export type AccountCategory = 'CASH_DRAWER' | 'MAIN_CASH' | 'SAFE' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';
export interface AccountItem {
  id: string; category: AccountCategory; name: string; institutionName: string | null;
  openingBalance: number; currentBalance: number; isActive: boolean; cashierName: string | null; editable: boolean;
}
export interface CashierItem {
  id: string; username: string; fullName: string; phone: string | null;
  accountStatus: 'ACTIVE' | 'INACTIVE' | 'LOCKED'; mustChangePassword: boolean;
  lastLoginAt: string | null; lockedUntil: string | null; drawerBalance: number | null; hasOpenShift: boolean;
}
export interface CashierWithPassword { cashier: CashierItem; temporaryPassword: string }

export const settingsApi = {
  services: () => apiJson<ServiceItem[]>('/settings/services'),
  createService: (b: { name: string; fundFlow: FundFlow; feeFollowsPrincipalAccount: boolean; tiers: FeeTier[] }) =>
    apiJson<ServiceItem>('/settings/services', { method: 'POST', body: b }),
  updateService: (id: string, b: Partial<{ name: string; isActive: boolean; feeFollowsPrincipalAccount: boolean }>) =>
    apiJson<ServiceItem>(`/settings/services/${id}`, { method: 'PATCH', body: b }),
  replaceTiers: (id: string, tiers: FeeTier[]) =>
    apiJson<ServiceItem>(`/settings/services/${id}/fee-tiers`, { method: 'PUT', body: { tiers } }),

  commission: () => apiJson<CommissionOverview>('/settings/commission'),
  settleCommission: (b: { amount: number; accountId: string; settledOn?: string; note?: string }) =>
    apiJson<{ id: string; pendingAfter: number }>('/settings/commission/settle', { method: 'POST', body: b }),

  accounts: () => apiJson<AccountItem[]>('/settings/accounts'),
  createAccount: (b: { category: 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT'; name: string; institutionName?: string; openingBalance: number }) =>
    apiJson<AccountItem>('/settings/accounts', { method: 'POST', body: b }),
  updateAccount: (id: string, b: Partial<{ name: string; institutionName: string | null; isActive: boolean }>) =>
    apiJson<AccountItem>(`/settings/accounts/${id}`, { method: 'PATCH', body: b }),

  cashiers: () => apiJson<CashierItem[]>('/settings/cashiers'),
  createCashier: (b: { fullName: string; username: string; phone?: string; openingCash: number }) =>
    apiJson<CashierWithPassword>('/settings/cashiers', { method: 'POST', body: b }),
  updateCashier: (id: string, b: Partial<{ fullName: string; phone: string | null; accountStatus: 'ACTIVE' | 'INACTIVE' }>) =>
    apiJson<CashierItem>(`/settings/cashiers/${id}`, { method: 'PATCH', body: b }),
  deleteCashier: (id: string, confirmUsername: string) =>
    apiJson<{ id: string }>(`/settings/cashiers/${id}`, { method: 'DELETE', body: { confirmUsername } }),
  resetPassword: (id: string) => apiJson<CashierWithPassword>(`/settings/cashiers/${id}/reset-password`, { method: 'POST' }),
};
