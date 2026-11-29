import { describe, it, expect } from 'vitest';
import type { RecordRow } from '@/features/erp/model';
import { vehicleKind } from '@/features/erp/vehicles';
import { unitVehicles } from '@/features/erp/unit-fleet';

const row = (id: string, kind: string, name: string, payload: Record<string, string>, sector_id: string | null = null): RecordRow => ({ id, kind, name, payload, sector_id, created_at: '2026-11-29T06:00:00Z' });

describe('صور الآليات', () => {
  it('كل آلية تأخذ الصورة المطابقة لوصفها', () => {
    expect(vehicleKind(row('1', 'vehicle', 'كابسة نفايات 01', {}))).toBe('garbage');
    expect(vehicleKind(row('2', 'vehicle', 'شفل 03', {}))).toBe('loader');
    expect(vehicleKind(row('3', 'vehicle', 'آلية 7', { type: 'لوري قلاب' }))).toBe('tipper');
    expect(vehicleKind(row('4', 'vehicle', 'آلية 9', { type: 'صهريج' }))).toBe('tanker');
    expect(vehicleKind(row('5', 'vehicle', 'آلية 11', {}))).toBe('truck');
  });
  it('خريطة القطاع تعرض آلياته وآليات شعبه فقط', () => {
    const sector = row('s', 'sector', 'قطاع الزهور', {});
    const records = [sector, row('d', 'department', 'شعبة النظافة', {}, 's'),
      row('v1', 'vehicle', 'كابسة نفايات 01', { sector: 'قطاع الزهور' }), row('v2', 'vehicle', 'شفل 02', { sector: 'شعبة النظافة' }), row('v3', 'vehicle', 'لوري قلاب 03', { sector: 'باب نركال' })];
    expect(unitVehicles(sector, records).map(v => v.id)).toEqual(['v1', 'v2']);
  });
});
