import type { Database } from '@/integrations/supabase/types';
import type { RecordRow } from './model';

export type StoreItem = Database['public']['Tables']['store_items']['Row'];
export type StoreMovement = Database['public']['Tables']['store_movements']['Row'];
export type StoreField = Database['public']['Tables']['store_fields']['Row'];

/** The store screen belongs to the stores department. */
export const isStore = (unit: RecordRow) => /مخازن|مخزن/.test(unit.name);

/** Balance after a withdrawal or an entry; null when the form must be refused. */
export function balanceAfter(balance: number, direction: 'in' | 'out', quantity: number): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  if (direction === 'out' && quantity > balance) return null;
  return direction === 'in' ? balance + quantity : balance - quantity;
}

/** Live stocktake: every movement with the balance it left behind, newest first. */
export function ledger(movements: StoreMovement[]) {
  const running = new Map<string, number>();
  return [...movements].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(m => {
    const balance = (running.get(m.item_id) ?? 0) + (m.direction === 'in' ? m.quantity : -m.quantity);
    running.set(m.item_id, balance);
    return { ...m, balance };
  }).reverse();
}

export function storeTotals(items: StoreItem[], movements: StoreMovement[]) {
  const sum = (direction: string) => movements.filter(m => m.direction === direction).reduce((t, m) => t + m.quantity, 0);
  return { items: items.length, stock: items.reduce((t, i) => t + i.quantity, 0), entered: sum('in'), withdrawn: sum('out') };
}
