import { describe, expect, it } from 'vitest';
import { marginLines } from '@/features/erp/margin-image';

describe('typed margin layout', () => {
  it('preserves Arabic paragraphs and blank lines', () => {
    expect(marginLines('للقسم المعني\n\nيرجى اتخاذ اللازم', text => text.length, 100)).toEqual(['للقسم المعني', '', 'يرجى اتخاذ اللازم']);
  });
  it('wraps long words without losing any characters', () => {
    const text = 'abcdefghijklmnop';
    const lines = marginLines(text, value => value.length, 5);
    expect(lines).toEqual(['abcde', 'fghij', 'klmno', 'p']);
    expect(lines.join('')).toBe(text);
  });
  it('wraps whole words when they fit individually', () => {
    expect(marginLines('يرجى اتخاذ اللازم', text => text.length, 10)).toEqual(['يرجى اتخاذ', 'اللازم']);
  });
});