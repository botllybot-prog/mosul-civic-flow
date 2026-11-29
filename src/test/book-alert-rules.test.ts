import { describe, expect, it } from 'vitest';
import { exceedsDwellLimit, validateAlertMinutes } from '@/features/erp/alert-rules';

describe('director book dwell alerts', () => {
  it('uses the duration chosen by the director, not a fixed default', () => {
    expect(validateAlertMinutes(90)).toBe(90);
    expect(exceedsDwellLimit('2026-11-29T05:00:00Z', '2026-11-29T06:10:00Z', 90)).toBe(false);
    expect(exceedsDwellLimit('2026-11-29T05:00:00Z', '2026-11-29T06:10:00Z', 60)).toBe(true);
  });
  it('alerts only after the duration has been exceeded, not at equality', () => {
    expect(exceedsDwellLimit('2026-11-29T05:00:00Z', '2026-11-29T06:00:00Z', 60)).toBe(false);
    expect(exceedsDwellLimit('2026-11-29T05:00:00Z', '2026-11-29T06:00:01Z', 60)).toBe(true);
  });
  it('rejects zero, negative and fractional durations', () => {
    for (const minutes of [0, -1, 1.5, NaN, Infinity]) expect(() => validateAlertMinutes(minutes)).toThrow();
  });
});