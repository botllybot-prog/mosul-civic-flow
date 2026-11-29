import { describe, it, expect } from 'vitest';
import type { ERPData, RecordRow, Movement } from '@/features/erp/model';
import { DIRECTOR, REGISTRY, boxOfBook, boxesOfBook, boxStats, canActOn, cleanUnitDisplayData, completionShares, handledBy, inboxOf, internalForwardUnits, minutesInBox, memoRole, memoTargets, myBox, replyOf, sentBy, toggleAll, toggleTarget, unseenIn } from '@/features/erp/mail-rules';

const book = (id: string, payload: Record<string, string>): RecordRow => ({ id, kind: 'book', name: id, payload, sector_id: null, created_at: '2026-11-29T06:00:00Z' });
const move = (id: string, book_id: string, station: string, unit_id: string | null, left_at: string | null, seen_at: string | null = null): Movement => ({ id, book_id, department: station, station, unit_id, entered_at: '2026-11-29T06:00:00Z', left_at, seen_at, actor_id: null });
const zuhoor = '11111111-1111-4111-8111-111111111111';
const nergal = '33333333-3333-4333-8333-333333333333';

describe('توحيد اسم وحدة الشؤون الإدارية القديمة', () => {
  it('يخفي الاسم المتقاعد مع الإبقاء على معرّف الوحدة والحركة للإحالة', () => {
    const legacyName = ['شؤون', 'المواطنين'].join(' ');
    const unit = { ...book('legacy-unit', {}), kind: 'department', name: legacyName };
    const data: ERPData = {
      records: [unit], movements: [{ ...move('m', 'b', 'registry', null, null), department: legacyName }],
      signatures: [], locations: [], roles: [], userId: '', alerts: [], alertRules: [], unreadAlerts: 0,
      alertTotal: 0, attachments: [], account: null, accounts: [],
    };

    const cleaned = cleanUnitDisplayData(data);
    expect(cleaned.records[0]).toMatchObject({ id: 'legacy-unit', name: 'الشؤون الإدارية' });
    expect(cleaned.movements[0]?.department).toBe('الشؤون الإدارية');
  });
});

describe('دورة الكتاب الوارد', () => {
  it('الكتاب المسجل في الوارد يكون عند الإدارية، ثم عند المدير بعد الإحالة', () => {
    expect(boxOfBook(book('a', { stage: 'registry_in' }))).toBe(REGISTRY);
    expect(boxOfBook(book('a', { stage: 'director' }))).toBe(DIRECTOR);
  });
  it('الكتاب المحال إلى قطاع يظهر في بريده الوارد فقط', () => {
    const books = [book('a', { stage: 'unit', unit_id: zuhoor })];
    expect(inboxOf(zuhoor, books).map(b => b.id)).toEqual(['a']);
    expect(inboxOf(nergal, books)).toEqual([]);
    expect(inboxOf(DIRECTOR, books)).toEqual([]);
  });
  it('بعد إعادة الكتاب للمدير يعود إلى بريد المدير للتوقيع ثم إلى الإدارية للصادر', () => {
    expect(boxOfBook(book('a', { stage: 'director_sign', unit_id: zuhoor }))).toBe(DIRECTOR);
    expect(boxOfBook(book('a', { stage: 'registry_out', unit_id: zuhoor }))).toBe(REGISTRY);
  });
  it('الكتاب المؤرشف لا يبقى في بريد أي جهة', () => {
    expect(boxOfBook(book('a', { stage: 'archived', unit_id: zuhoor }))).toBeNull();
  });
  it('الكتاب الجديد المرفق لا يظهر كبريد مستقل', () => {
    const books = [book('a', { stage: 'unit', unit_id: zuhoor }), book('r', { parent_id: 'a', unit_id: zuhoor, stage: 'reply' })];
    expect(inboxOf(zuhoor, books).map(b => b.id)).toEqual(['a']);
  });
  it('الإشعار يظهر للبريد الذي لم يُفتح ويختفي بعد فتحه', () => {
    const books = [book('a', { stage: 'unit', unit_id: zuhoor })];
    expect(unseenIn(zuhoor, books, [move('m', 'a', 'unit', zuhoor, null)])).toHaveLength(1);
    expect(unseenIn(zuhoor, books, [move('m', 'a', 'unit', zuhoor, null, '2026-11-29T07:00:00Z')])).toHaveLength(0);
  });
  it('الكتاب الذي غادر القطاع يظهر في المحال والمنجز', () => {
    const books = [book('a', { stage: 'director_sign', unit_id: zuhoor })];
    const moves = [move('m1', 'a', 'unit', zuhoor, '2026-11-29T08:00:00Z'), move('m2', 'a', 'director_sign', null, null)];
    expect(handledBy(zuhoor, books, moves).map(b => b.id)).toEqual(['a']);
    expect(handledBy(nergal, books, moves)).toEqual([]);
  });
  it('الإجراء على الكتاب لصاحب الدور فقط، والمدير ينوب عن الإدارية', () => {
    const referred = book('a', { stage: 'unit', unit_id: zuhoor });
    expect(canActOn(referred, false, zuhoor)).toBe(true);
    expect(canActOn(referred, false, nergal)).toBe(false);
    expect(canActOn(referred, false, REGISTRY)).toBe(false);
    expect(canActOn(referred, true, DIRECTOR)).toBe(false);
    expect(canActOn(book('a', { stage: 'director' }), true, DIRECTOR)).toBe(true);
    expect(canActOn(book('a', { stage: 'registry_in' }), true, DIRECTOR)).toBe(true);
    expect(canActOn(book('a', { stage: 'director' }), false, REGISTRY)).toBe(false);
    expect(canActOn(book('a', { stage: 'archived' }), true, DIRECTOR)).toBe(false);
  });
  it('حساب القسم يعمل من صفحة قسمه، وحساب الإدارية من صفحة الوارد والصادر', () => {
    expect(myBox(false, { kind: 'unit', unit_id: zuhoor })).toBe(zuhoor);
    expect(myBox(false, { kind: 'registry', unit_id: null })).toBe(REGISTRY);
    expect(myBox(true, null)).toBe(DIRECTOR);
    expect(myBox(false, null)).toBeNull();
  });
  it('الكتاب المحال إلى أكثر من جهة يظهر في بريد كل منها، ويبقى عند الباقين بعد أن تنجز إحداها', () => {
    const books = [book('a', { stage: 'unit', unit_id: zuhoor }), book('r', { parent_id: 'a', unit_id: nergal, stage: 'reply' })];
    const both = [move('m1', 'a', 'unit', zuhoor, null), move('m2', 'a', 'unit', nergal, null)];
    expect(boxesOfBook(books[0]!, both)).toEqual([zuhoor, nergal]);
    expect(inboxOf(zuhoor, books, both).map(b => b.id)).toEqual(['a']);
    expect(inboxOf(nergal, books, both).map(b => b.id)).toEqual(['a']);
    expect(canActOn(books[0]!, false, nergal, both)).toBe(true);
    expect(replyOf(books[0]!, books, nergal)?.id).toBe('r');
    expect(replyOf(books[0]!, books, zuhoor)).toBeUndefined();
    const oneDone = [move('m1', 'a', 'unit', zuhoor, null), move('m2', 'a', 'unit', nergal, '2026-11-29T09:00:00Z')];
    expect(inboxOf(nergal, books, oneDone)).toEqual([]);
    expect(inboxOf(zuhoor, books, oneDone).map(b => b.id)).toEqual(['a']);
    expect(handledBy(nergal, books, oneDone).map(b => b.id)).toEqual(['a']);
    expect(canActOn(books[0]!, false, nergal, oneDone)).toBe(false);
  });
  it('خيار استلام الأجوبة فوراً: الجواب المنجز يصل بريد المدير، ويبقى المسار مفتوحاً حتى تكتمل كل الجهات', () => {
    const waiting = book('a', { stage: 'unit', unit_id: zuhoor, early_replies: 'true' });
    const arrived = [move('m1', 'a', 'unit', zuhoor, null), move('m2', 'a', 'unit', nergal, '2026-11-29T09:00:00Z'), move('m3', 'a', 'director_sign', null, null)];
    expect(inboxOf(DIRECTOR, [waiting], arrived).map(b => b.id)).toEqual(['a']);
    expect(unseenIn(DIRECTOR, [waiting], arrived)).toHaveLength(1);
    expect(inboxOf(zuhoor, [waiting], arrived).map(b => b.id)).toEqual(['a']);
    expect(boxOfBook(waiting, arrived)).toBe(zuhoor);
    expect(canActOn(waiting, false, zuhoor, arrived)).toBe(true);
    const read = [move('m1', 'a', 'unit', zuhoor, null), move('m2', 'a', 'unit', nergal, '2026-11-29T09:00:00Z'), move('m3', 'a', 'director_sign', null, '2026-11-29T09:30:00Z')];
    expect(inboxOf(DIRECTOR, [waiting], read)).toEqual([]);
    expect(inboxOf(zuhoor, [waiting], read).map(b => b.id)).toEqual(['a']);
    const withoutOption = [move('m1', 'a', 'unit', zuhoor, null), move('m2', 'a', 'unit', nergal, '2026-11-29T09:00:00Z')];
    expect(inboxOf(DIRECTOR, [book('a', { stage: 'unit', unit_id: zuhoor })], withoutOption)).toEqual([]);
  });
  it('مربعات الإحالة: تحديد جهة أو إلغاؤها، وتحديد الكل ثم إلغاء الكل', () => {
    expect(toggleTarget([], zuhoor)).toEqual([zuhoor]);
    expect(toggleTarget([zuhoor, nergal], zuhoor)).toEqual([nergal]);
    expect(toggleAll([zuhoor], [zuhoor, nergal])).toEqual([zuhoor, nergal]);
    expect(toggleAll([zuhoor, nergal], [zuhoor, nergal])).toEqual([]);
  });
  it('ملخص القطاع: وارد كتابين، أُنجز أحدهما، فنسبة الإنجاز 50% والأقدم المعلق هو موضع التأخير', () => {
    const at = (h: number) => `2026-11-29T${String(h).padStart(2, '0')}:00:00Z`;
    const timed = (id: string, b: string, from: number, to: number | null): Movement => ({ id, book_id: b, department: 'unit', station: 'unit', unit_id: zuhoor, entered_at: at(from), left_at: to === null ? null : at(to), seen_at: null, actor_id: null });
    const books = [book('a', { stage: 'archived', unit_id: zuhoor }), book('b', { stage: 'unit', unit_id: zuhoor }), book('r', { parent_id: 'a', unit_id: zuhoor, stage: 'archived' })];
    const moves = [timed('m1', 'a', 6, 8), timed('m2', 'b', 7, null)];
    const now = new Date(at(10)).getTime();
    expect(minutesInBox(zuhoor, 'a', moves, now)).toBe(120);
    const stats = boxStats(zuhoor, books, moves, now);
    expect(stats).toMatchObject({ received: 2, waiting: 1, done: 1, outgoing: 1, percent: 50, averageMinutes: 150 });
    expect(stats.slowest?.book.id).toBe('b');
    expect(stats.slowest?.minutes).toBe(180);
    expect(boxStats(nergal, books, moves, now)).toMatchObject({ received: 0, percent: 0, slowest: null });
  });
  it('مراسلات الأقسام: الكتاب يصل بريد الجهات المحددة فقط، والمدير منها إن اختير', () => {
    const memo = book('k', { stage: 'memo', from_box: zuhoor });
    const moves = [move('m1', 'k', 'memo', nergal, null), move('m2', 'k', 'memo_director', null, null)];
    expect(inboxOf(nergal, [memo], moves).map(b => b.id)).toEqual(['k']);
    expect(inboxOf(DIRECTOR, [memo], moves).map(b => b.id)).toEqual(['k']);
    expect(inboxOf(REGISTRY, [memo], moves)).toEqual([]);
    expect(inboxOf(zuhoor, [memo], moves)).toEqual([]);
    expect(unseenIn(nergal, [memo], moves)).toHaveLength(1);
    expect(memoRole(memo, nergal, moves)).toBe('received');
    expect(memoRole(memo, zuhoor, moves)).toBeNull();
    expect(sentBy(zuhoor, [memo]).map(b => b.id)).toEqual(['k']);
  });
  it('مراسلات الأقسام: المسودة تبقى عند الجهة التي أعدّتها ولا تصل أحداً قبل الإرسال', () => {
    const draft = book('k', { stage: 'memo_draft', from_box: zuhoor });
    expect(inboxOf(nergal, [draft], [])).toEqual([]);
    expect(memoRole(draft, zuhoor, [])).toBe('draft');
    expect(memoRole(draft, nergal, [])).toBeNull();
    expect(boxStats(zuhoor, [draft], [], 0).outgoing).toBe(0);
  });
  it('مراسلات الأقسام: الجهة التي أجابت أو حفظت يخرج الكتاب من بريدها ويبقى عند غيرها', () => {
    const memo = book('k', { stage: 'memo', from_box: zuhoor });
    const moves = [move('m1', 'k', 'memo', nergal, '2026-11-29T09:00:00Z'), move('m2', 'k', 'memo_director', null, null)];
    expect(inboxOf(nergal, [memo], moves)).toEqual([]);
    expect(handledBy(nergal, [memo], moves).map(b => b.id)).toEqual(['k']);
    expect(inboxOf(DIRECTOR, [memo], moves).map(b => b.id)).toEqual(['k']);
    expect(boxStats(zuhoor, [memo], moves, 0).outgoing).toBe(1);
  });
  it('مراسلات الأقسام: لا توجَّه الجهة الكتاب إلى نفسها', () => {
    expect(memoTargets(zuhoor, [DIRECTOR, REGISTRY, zuhoor, nergal])).toEqual([DIRECTOR, REGISTRY, nergal]);
  });
  it('الإحالة الداخلية من جهة مستلمة لا تعرض الشعب', () => {
    const sector = { ...book(zuhoor, {}), kind: 'sector', sector_id: null };
    const department = { ...book(nergal, {}), kind: 'department', sector_id: null };
    const section = { ...book('55555555-5555-4555-8555-555555555555', {}), kind: 'department', sector_id: zuhoor };
    expect(internalForwardUnits([sector, department, section]).map(unit => unit.id)).toEqual([zuhoor, nergal]);
  });
});

describe('نسب الإنجاز في لوحة المدير', () => {
  it('لا توجد نسبة عند عدم وجود كتب أو مذكرات', () => {
    const shares = completionShares([]);
    expect(shares.books).toMatchObject({ total: 0, percent: 0 });
    expect(shares.memos).toMatchObject({ total: 0, percent: 0 });
  });
  it('نسبة إنجاز الكتب تُحسب من الكتب الواردة المؤرشفة فقط، دون الأجوبة والمذكرات', () => {
    const books = [
      book('a', { stage: 'archived' }), book('ra', { stage: 'archived', parent_id: 'a' }),
      book('b', { stage: 'unit' }), book('c', { stage: 'director_sign' }), book('d', { stage: 'registry_in' }),
      book('m', { stage: 'memo', from_box: 'director' }),
    ];
    expect(completionShares(books).books).toEqual({ total: 4, done: 1, signing: 1, progress: 2, percent: 25 });
  });
  it('نسبة الإجابة على المذكرات منفصلة: تُحتسب المذكرة مجابة عند وصول جواب مرسل لها', () => {
    const books = [
      book('a', { stage: 'archived' }),
      book('m1', { stage: 'memo_done', from_box: 'director' }), book('r1', { stage: 'memo_done', from_box: zuhoor, reply_to: 'm1' }),
      book('m2', { stage: 'memo', from_box: 'director' }), book('r2', { stage: 'memo_draft', from_box: nergal, reply_to: 'm2' }),
      book('m3', { stage: 'memo_done', from_box: zuhoor }),
      book('m4', { stage: 'memo_draft', from_box: zuhoor }),
    ];
    expect(completionShares(books).memos).toEqual({ total: 3, answered: 1, filed: 1, waiting: 1, percent: 33 });
    expect(completionShares(books).books.percent).toBe(100);
  });
});
