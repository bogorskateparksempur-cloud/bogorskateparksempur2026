import type { SupabaseClient } from '@supabase/supabase-js';
import type { Balance, Outlet, Price, ProductVariant, Session } from '../types';
import type { OperationalSalesSummary } from './operationalSalesSummary.mjs';
import type { SaleSnapshot } from './saleTotalGuard.mjs';

export const OPERATIONAL_SUMMARY_RPC: 'get_pos_operational_sales_summary';
export function jakartaToday(now?: Date): string;
export function loadCatalog(
  client: SupabaseClient,
  options?: { today?: string },
): Promise<{ store: Outlet; variants: ProductVariant[]; prices: Price[] }>;
export function loadOperationalSummary(
  client: SupabaseClient,
  options: { outletId: string; businessDate?: string | null },
): Promise<OperationalSalesSummary>;
export type RecentSale = { id: string; transaction_number: string; status: string; payment_state: string; amount_due: number | string; created_at: string };
export function loadOutletState(
  client: SupabaseClient,
  options: { outletId: string; userId: string },
): Promise<{ balances: Balance[]; session: Session | null; sales: RecentSale[]; summary: OperationalSalesSummary }>;
export function readSaleSnapshot(client: SupabaseClient, saleId: string): Promise<SaleSnapshot>;
