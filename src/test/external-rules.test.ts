import { expect, it } from 'vitest';
import { canExternalDispatch, externalRecipients } from '@/features/erp/external-rules';

it('الصادر الخارجي للمدير والإدارية وليس للقطاعات', () => {
  expect(canExternalDispatch('director', true)).toBe(true);
  expect(canExternalDispatch('registry', false)).toBe(true);
  expect(canExternalDispatch('sector', false)).toBe(false);
  expect(canExternalDispatch(null, false)).toBe(false);
});
it('تحتفظ نسخة الصادر بالدوائر المختارة حتى عند تغير دليل الجهات', () => {
  const recipients = [{ id: 'water', name: 'دائرة ماء نينوى', official_name: 'مديرية ماء نينوى' }, { id: 'sewer', name: 'دائرة المجاري', official_name: 'مديرية مجاري نينوى' }];
  expect(externalRecipients.parse(recipients).map(row => row.name)).toEqual(['دائرة ماء نينوى','دائرة المجاري']);
  expect(externalRecipients.safeParse([{ id: 'water' }]).success).toBe(false);
});