import { describe, it, expect } from 'vitest';
import { type StoreMovement, balanceAfter, ledger } from '@/features/erp/store-rules';

const move = (id: string, item_id: string, direction: string, quantity: number, minute: number): StoreMovement => ({ id, item_id, direction, quantity, party: '', note: '', user_id: 'u', created_at: `2026-11-29T08:${String(minute).padStart(2, '0')}:00Z` });

describe('جرد المخازن', () => {
  it('الإدخال يزيد رصيد المادة والسحب ينقصه', () => {
    expect(balanceAfter(10, 'in', 5)).toBe(15);
    expect(balanceAfter(10, 'out', 4)).toBe(6);
    expect(balanceAfter(10, 'out', 10)).toBe(0);
  });
  it('لا يُسحب أكثر من الرصيد ولا تُقبل كمية صفرية أو سالبة', () => {
    expect(balanceAfter(10, 'out', 11)).toBeNull();
    expect(balanceAfter(10, 'in', 0)).toBeNull();
    expect(balanceAfter(10, 'out', -2)).toBeNull();
  });
  it('الجرد الآني يعرض الرصيد بعد كل حركة لكل مادة على حدة', () => {
    const log = ledger([move('1', 'a', 'in', 20, 1), move('2', 'b', 'in', 7, 2), move('3', 'a', 'out', 5, 3), move('4', 'a', 'in', 2, 4)]);
    expect(log.map(m => [m.id, m.balance])).toEqual([['4', 17], ['3', 15], ['2', 7], ['1', 20]]);
  });
});
