import { describe, expect, it } from 'vitest';
import { canRegistryRefer, DIRECTOR, REGISTRY, inboxOf, unseenIn } from '@/features/erp/mail-rules';
import type { RecordRow, Movement } from '@/features/erp/model';

const book = (stage: string): RecordRow => ({ id: 'book', name: 'تعميم', kind: 'book', sector_id: null, payload: { stage }, created_at: '' });
const move = (station: string, unit: string | null): Movement => ({ id: station + (unit ?? ''), book_id: 'book', station, unit_id: unit, department: station, entered_at: '2026-11-29T20:00:00Z', left_at: null, seen_at: null, actor_id: null });

describe('إحالة وارد الإدارية', () => {
  it('تتيح للإدارية تعميم الوارد الرسمي والمذكرة المستلمة', () => {
    expect(canRegistryRefer(book('registry_in'), REGISTRY, false, REGISTRY, [])).toBe(true);
    expect(canRegistryRefer(book('memo'), REGISTRY, false, REGISTRY, [move('memo_registry', null)])).toBe(true);
  });
  it('تمنع الإحالة من جهة أخرى أو بعد مغادرة الوارد وتسمح للمدير من صفحة الإدارية', () => {
    expect(canRegistryRefer(book('registry_in'), 'sector', false, REGISTRY, [])).toBe(false);
    expect(canRegistryRefer(book('memo_done'), REGISTRY, false, REGISTRY, [])).toBe(false);
    expect(canRegistryRefer(book('memo'), REGISTRY, false, REGISTRY, [])).toBe(false);
    expect(canRegistryRefer(book('registry_in'), DIRECTOR, true, DIRECTOR, [])).toBe(false);
    expect(canRegistryRefer(book('registry_in'), DIRECTOR, true, REGISTRY, [])).toBe(true);
  });
  it('يصل التعميم كبريد وارد وإشعار لكل جهة محددة دون غيرها', () => {
    const circulated = book('memo');
    const movements = [move('memo', 'department'), move('memo', 'sector')];
    expect(inboxOf('department', [circulated], movements).map(row => row.id)).toEqual(['book']);
    expect(inboxOf('sector', [circulated], movements).map(row => row.id)).toEqual(['book']);
    expect(unseenIn('department', [circulated], movements)).toHaveLength(1);
    expect(unseenIn('sector', [circulated], movements)).toHaveLength(1);
    expect(inboxOf('other', [circulated], movements)).toEqual([]);
    expect(inboxOf(REGISTRY, [circulated], movements)).toEqual([]);
  });
});