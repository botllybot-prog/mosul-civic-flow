import { type RecordRow, type Movement, value } from './model';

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
export function replyOf(book: RecordRow, books: RecordRow[]) { return books.find(b => value(b, 'parent_id') === book.id); }

/** The mailbox that holds the book right now; null when it is archived or outside the cycle. */
export function boxOfBook(book: RecordRow): Box | null {
  switch (value(book, 'stage')) {
    case 'registry_in': case 'registry_out': return REGISTRY;
    case 'director': case 'director_sign': return DIRECTOR;
    case 'unit': return value(book, 'unit_id') || null;
    default: return null;
  }
}

export function boxOfMovement(m: Movement): Box | null {
  if (m.station === 'registry_in' || m.station === 'registry_out') return REGISTRY;
  if (m.station === 'director' || m.station === 'director_sign') return DIRECTOR;
  if (m.station === 'unit') return m.unit_id;
  if (m.department === 'المدير') return DIRECTOR;
  if (m.department.includes('الإدارية')) return REGISTRY;
  return m.unit_id;
}

/** Incoming mail of a box: only the books referred to it and still waiting there. */
export function inboxOf(box: Box, books: RecordRow[]) { return rootBooks(books).filter(b => boxOfBook(b) === box); }

/** Books that passed through the box and have already left it. */
export function handledBy(box: Box, books: RecordRow[], movements: Movement[]) {
  const ids = new Set(movements.filter(m => m.left_at && boxOfMovement(m) === box).map(m => m.book_id));
  return rootBooks(books).filter(b => ids.has(b.id) && boxOfBook(b) !== box);
}

/** Open movements that arrived at the box and were not opened yet: the notification list. */
export function unseenIn(box: Box, books: RecordRow[], movements: Movement[]) {
  const waiting = new Set(inboxOf(box, books).map(b => b.id));
  return movements.filter(m => !m.left_at && !m.seen_at && waiting.has(m.book_id) && boxOfMovement(m) === box);
}

/** The mailbox a signed-in user works from. */
export function myBox(admin: boolean, account: { kind: string; unit_id: string | null } | null): Box | null {
  if (account) return account.kind === 'registry' ? REGISTRY : account.unit_id;
  return admin ? DIRECTOR : null;
}

/** Each step belongs to the box holding the book; the director may also stand in for the registry. */
export function canActOn(book: RecordRow, admin: boolean, mine: Box | null) {
  const holder = boxOfBook(book);
  return holder !== null && (holder === mine || (admin && (holder === DIRECTOR || holder === REGISTRY)));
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
  const waiting = inboxOf(box, books);
  const done = received.length - waiting.filter(b => visited.has(b.id)).length;
  const outgoing = box === REGISTRY ? books.filter(b => isReply(b) && value(b, 'out_number') !== '').length
    : box === DIRECTOR ? done : books.filter(b => isReply(b) && value(b, 'unit_id') === box).length;
  const times = received.map(b => minutesInBox(box, b.id, movements, now));
  const slowest = waiting.map(book => ({ book, minutes: minutesInBox(box, book.id, movements, now) })).sort((a, b) => b.minutes - a.minutes)[0] ?? null;
  return {
    received: received.length, waiting: waiting.length, done, outgoing,
    percent: received.length ? Math.round(done / received.length * 100) : 0,
    averageMinutes: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0,
    slowest,
  };
}
