import { type ERPData, type RecordRow, type Movement, value } from './model';

export function isCitizenAffairsName(name: string) { return /(?:شؤون|خدمات?)\s*المواطن(?:ين)?/.test(name); }
export function displayUnitName(name: string) { return isCitizenAffairsName(name) ? 'الشؤون الإدارية' : name; }
/** Keep old unit IDs routable while presenting the retired citizen-affairs unit as administrative affairs. */
export function cleanUnitDisplayData(data: ERPData): ERPData {
  return {
    ...data,
    records: data.records.map(record => {
      const payload = record.payload && typeof record.payload === 'object' && !Array.isArray(record.payload) ? { ...record.payload } : {};
      const department = String(payload['department'] ?? '');
      const sector = String(payload['sector'] ?? '');
      return {
        ...record,
        name: record.kind === 'department' || record.kind === 'sector' ? displayUnitName(record.name) : record.name,
        payload: {
          ...payload,
          ...(isCitizenAffairsName(department) ? { department: 'الشؤون الإدارية' } : {}),
          ...(isCitizenAffairsName(sector) ? { sector: 'الشؤون الإدارية' } : {}),
        },
      };
    }),
    movements: data.movements.map(movement => isCitizenAffairsName(movement.department) ? { ...movement, department: 'الشؤون الإدارية' } : movement),
  };
}

/** A mailbox: the registry (الإدارية), the director, or a department/sector id. */
export type Box = string;
export const REGISTRY = 'registry';
export const DIRECTOR = 'director';

export const stageLabels: Record<string, string> = {
  registry_in: 'الإدارية • الوارد',
  director: 'عند المدير للهامش والتوقيع',
  unit: 'قيد المعالجة',
  director_sign: 'بانتظار توقيع المدير',
  registry_out: 'الإدارية • الصادر',
  archived: 'مؤرشف',
  memo_draft: 'مسودة • لم تُرسل بعد',
  memo: 'مراسلة داخلية • بانتظار الاطلاع',
  memo_done: 'مراسلة داخلية • مكتملة',
};

export const stageSteps = [
  { stage: 'registry_in', label: 'الوارد', detail: 'رقم وتاريخ وختم' },
  { stage: 'director', label: 'المدير', detail: 'هامش وتوقيع وإحالة' },
  { stage: 'unit', label: 'القسم أو القطاع', detail: 'معالجة وكتاب جديد' },
  { stage: 'director_sign', label: 'المدير', detail: 'توقيع الكتاب الجديد' },
  { stage: 'registry_out', label: 'الصادر', detail: 'رقم وتاريخ الصادر' },
  { stage: 'archived', label: 'الأرشيف', detail: 'حفظ الوارد والصادر' },
];

export function isReply(book: RecordRow) { return value(book, 'parent_id') !== ''; }
export function rootBooks(books: RecordRow[]) { return books.filter(b => !isReply(b)); }
/** Every new book attached to the original: one per unit that answered it. */
export function repliesOf(book: RecordRow, books: RecordRow[]) { return books.filter(b => value(b, 'parent_id') === book.id); }
/** The attached new book, or the one a given unit wrote when the original went to several units. */
export function replyOf(book: RecordRow, books: RecordRow[], unit?: string) { return repliesOf(book, books).find(b => unit === undefined || value(b, 'unit_id') === unit); }

/** Every mailbox holding the book right now: a book referred to several units waits in each of them until it returns it. */
export function boxesOfBook(book: RecordRow, movements: Movement[] = []): Box[] {
  switch (value(book, 'stage')) {
    case 'registry_in': case 'registry_out': return [REGISTRY];
    case 'director': case 'director_sign': return [DIRECTOR];
    case 'unit': {
      const open = movements.flatMap(m => m.book_id === book.id && !m.left_at && m.station === 'unit' && m.unit_id ? [m.unit_id] : []);
      const single = value(book, 'unit_id');
      const units = open.length ? [...new Set(open)] : single ? [single] : [];
      // With early replies on, an answer that came back waits at the director too while the other units still work.
      return repliesAtDirector(book, movements) ? [...units, DIRECTOR] : units;
    }
    // An internal letter waits in the mailbox of every recipient that has not answered or filed it yet.
    case 'memo': return [...new Set(movements.flatMap(m => { const box = m.book_id === book.id && !m.left_at ? boxOfMovement(m) : null; return box ? [box] : []; }))];
    default: return [];
  }
}

/** An internal letter or memo a unit writes itself, unlike a book that entered through the registry. */
export function isMemo(book: RecordRow) { return value(book, 'stage').startsWith('memo'); }
/** Letters and memos a box wrote, newest first; drafts included. */
export function sentBy(box: Box, books: RecordRow[]) { return books.filter(b => isMemo(b) && value(b, 'from_box') === box).reverse(); }
/** What a box may do with an internal letter: finish its own draft, or answer one it received. */
export function memoRole(book: RecordRow, mine: Box | null, movements: Movement[]): 'draft' | 'received' | null {
  if (mine === null) return null;
  if (value(book, 'stage') === 'memo_draft') return value(book, 'from_box') === mine ? 'draft' : null;
  return value(book, 'stage') === 'memo' && boxesOfBook(book, movements).includes(mine) ? 'received' : null;
}
/** Answers that were sent back for an internal letter. */
export function answersTo(book: RecordRow, books: RecordRow[]) { return books.filter(b => value(b, 'reply_to') === book.id && value(b, 'stage') !== 'memo_draft'); }
/** A letter can go to any mailbox except the one that writes it. */
export function memoTargets(mine: Box, all: Box[]) { return all.filter(id => id !== mine); }
/** Internal forwarding targets omit sector sections; the receiving sector or department routes to its own sections. */
export function internalForwardUnits(units: RecordRow[]) { return units.filter(unit => unit.kind === 'sector' || (unit.kind === 'department' && !unit.sector_id)); }

/** Registry circulation is available only from its incoming mailbox, never from a completed or other unit's book. */
export function canRegistryRefer(book: RecordRow, mine: Box | null, admin: boolean, viewingBox: Box, movements: Movement[]) {
  if (viewingBox !== REGISTRY || (mine !== REGISTRY && !admin)) return false;
  return value(book, 'stage') === 'registry_in' || (value(book, 'stage') === 'memo' && boxesOfBook(book, movements).includes(REGISTRY));
}

/** True while a finished unit's answer waits at the director although other units still hold the book. */
export function repliesAtDirector(book: RecordRow, movements: Movement[]) {
  return value(book, 'stage') === 'unit' && movements.some(m => m.book_id === book.id && !m.left_at && m.station === 'director_sign');
}

/** The first mailbox that holds the book; null when it is archived or outside the cycle. */
export function boxOfBook(book: RecordRow, movements: Movement[] = []): Box | null { return boxesOfBook(book, movements)[0] ?? null; }

/** Referral choices: tick or untick one unit, or all of them at once. */
export function toggleTarget(picked: string[], id: string) { return picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]; }
export function toggleAll(picked: string[], all: string[]) { return all.length > 0 && all.every(id => picked.includes(id)) ? [] : [...all]; }

export function boxOfMovement(m: Movement): Box | null {
  if (m.station === 'memo') return m.unit_id;
  if (m.station === 'memo_director') return DIRECTOR;
  if (m.station === 'memo_registry') return REGISTRY;
  if (m.station === 'registry_in' || m.station === 'registry_out') return REGISTRY;
  if (m.station === 'director' || m.station === 'director_sign') return DIRECTOR;
  if (m.station === 'unit') return m.unit_id;
  if (m.department === 'المدير') return DIRECTOR;
  if (m.department.includes('الإدارية')) return REGISTRY;
  return m.unit_id;
}

/** Incoming mail of a box: only the books referred to it and still waiting there. */
export function inboxOf(box: Box, books: RecordRow[], movements: Movement[] = []) { return rootBooks(books).filter(b => boxesOfBook(b, movements).includes(box)); }

/** Books that passed through the box and have already left it. */
export function handledBy(box: Box, books: RecordRow[], movements: Movement[]) {
  const ids = new Set(movements.filter(m => m.left_at && boxOfMovement(m) === box).map(m => m.book_id));
  return rootBooks(books).filter(b => ids.has(b.id) && !boxesOfBook(b, movements).includes(box));
}

/** Open movements that arrived at the box and were not opened yet: the notification list. */
export function unseenIn(box: Box, books: RecordRow[], movements: Movement[]) {
  const waiting = new Set(inboxOf(box, books, movements).map(b => b.id));
  return movements.filter(m => !m.left_at && !m.seen_at && waiting.has(m.book_id) && boxOfMovement(m) === box);
}

/** The mailbox a signed-in user works from. */
export function myBox(admin: boolean, account: { kind: string; unit_id: string | null } | null): Box | null {
  if (account) return account.kind === 'registry' ? REGISTRY : account.unit_id;
  return admin ? DIRECTOR : null;
}

/** Each step belongs to the box holding the book; the director may also stand in for the registry. */
export function canActOn(book: RecordRow, admin: boolean, mine: Box | null, movements: Movement[] = []) {
  const holders = boxesOfBook(book, movements);
  return (mine !== null && holders.includes(mine)) || (admin && holders.some(h => h === DIRECTOR || h === REGISTRY));
}

/** Minutes a book has spent in a box, over every visit. */
export function minutesInBox(box: Box, bookId: string, movements: Movement[], now: number) {
  return movements.filter(m => m.book_id === bookId && boxOfMovement(m) === box)
    .reduce((total, m) => total + Math.max(0, Math.floor(((m.left_at ? new Date(m.left_at).getTime() : now) - new Date(m.entered_at).getTime()) / 60000)), 0);
}

/** Work summary of a box: received, outgoing, completion share, time per book and the slowest waiting book. */
export function boxStats(box: Box, books: RecordRow[], movements: Movement[], now: number) {
  const visited = new Set(movements.filter(m => boxOfMovement(m) === box).map(m => m.book_id));
  const received = rootBooks(books).filter(b => visited.has(b.id));
  const waiting = inboxOf(box, books, movements);
  const done = received.length - waiting.filter(b => visited.has(b.id)).length;
  const letters = sentBy(box, books).filter(b => value(b, 'stage') !== 'memo_draft').length;
  const outgoing = letters + (box === REGISTRY ? books.filter(b => isReply(b) && value(b, 'out_number') !== '').length
    : box === DIRECTOR ? done : books.filter(b => isReply(b) && value(b, 'unit_id') === box).length);
  const times = received.map(b => minutesInBox(box, b.id, movements, now));
  const slowest = waiting.map(book => ({ book, minutes: minutesInBox(box, book.id, movements, now) })).sort((a, b) => b.minutes - a.minutes)[0] ?? null;
  return {
    received: received.length, waiting: waiting.length, done, outgoing,
    percent: received.length ? Math.round(done / received.length * 100) : 0,
    averageMinutes: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0,
    slowest,
  };
}

/** Official books that entered through the registry: no answers and no internal letters. */
export function officialBooks(books: RecordRow[]) { return books.filter(b => !isReply(b) && !isMemo(b) && value(b, 'from_box') === ''); }
/**
 * Two separate completion shares, counted from the real records only:
 * official books are done once archived; a sent memo is done once an answer to it was sent back.
 */
export function completionShares(books: RecordRow[]) {
  const official = officialBooks(books);
  const archived = official.filter(b => value(b, 'stage') === 'archived').length;
  const signing = official.filter(b => value(b, 'stage') === 'director_sign').length;
  const memos = books.filter(b => isMemo(b) && value(b, 'stage') !== 'memo_draft' && value(b, 'reply_to') === '');
  const answered = memos.filter(m => answersTo(m, books).length > 0).length;
  const filed = memos.filter(m => value(m, 'stage') === 'memo_done' && answersTo(m, books).length === 0).length;
  const share = (part: number, total: number) => total ? Math.round(part / total * 100) : 0;
  return {
    books: { total: official.length, done: archived, signing, progress: official.length - archived - signing, percent: share(archived, official.length) },
    memos: { total: memos.length, answered, filed, waiting: memos.length - answered - filed, percent: share(answered, memos.length) },
  };
}
