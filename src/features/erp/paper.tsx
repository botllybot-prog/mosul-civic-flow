import { Building2 } from 'lucide-react';
import { type RecordRow, type Signature, value } from './model';
import { DIRECTOR, REGISTRY, toggleAll, toggleTarget } from './mail-rules';

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
export const when = (iso: string) => new Date(iso).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' });
export const readable = (message: string) => /[\u0600-\u06FF]/.test(message) ? message : 'تعذر تنفيذ الإجراء. تحقق من الصلاحية وحاول مرة أخرى.';

export function boxName(box: string, records: RecordRow[]) {
  if (box === REGISTRY) return 'الشؤون الإدارية • الوارد والصادر';
  if (box === DIRECTOR) return 'مكتب المدير';
  return records.find(r => r.id === box)?.name ?? '';
}

export type UnitGroup = { label: string; items: RecordRow[] };
/** Tick boxes for the units that should receive the book, with one box that ticks them all. */
export function PickUnits({ legend, groups, picked, onChange }: { legend: string; groups: UnitGroup[]; picked: string[]; onChange: (next: string[]) => void }) {
  const all = groups.flatMap(g => g.items.map(u => u.id));
  return <fieldset className="mail-pick">
    <legend>{legend}{picked.length > 0 && <span className="count-label">{picked.length} محددة</span>}</legend>
    <label className="mail-pick-all"><input type="checkbox" checked={all.length > 0 && all.every(id => picked.includes(id))} onChange={() => onChange(toggleAll(picked, all))}/>تحديد الكل</label>
    {groups.filter(g => g.items.length > 0).map(g => <div key={g.label} role="group" aria-label={g.label}><small>{g.label}</small>
      {g.items.map(u => <label key={u.id}><input type="checkbox" checked={picked.includes(u.id)} onChange={() => onChange(toggleTarget(picked, u.id))}/>{u.name}</label>)}
    </div>)}
  </fieldset>;
}

export function Paper({ book, signatures, reply = false, label }: { book: RecordRow; signatures: Signature[]; reply?: boolean; label?: string }) {
  const margins = signatures.filter(s => s.kind === 'margin');
  const stamps = signatures.filter(s => s.kind === 'stamp');
  const signs = signatures.filter(s => s.kind === 'signature');
  return <article className="paper" aria-label={label ?? (reply ? 'الكتاب الجديد' : 'الكتاب الوارد')}>
    <header className="paper-head">
      <div><strong>جمهورية العراق</strong><span>مديرية بلدية الموصل</span>{reply && <span>{value(book, 'source')}</span>}</div>
      <Building2/>
      <dl>{reply ? <>
        <div><dt>العدد</dt><dd dir="ltr">{value(book, 'reply_number')}</dd></div><div><dt>التاريخ</dt><dd dir="ltr">{value(book, 'reply_date')}</dd></div>
        {value(book, 'out_number') && <><div><dt>رقم الصادر</dt><dd dir="ltr">{value(book, 'out_number')}</dd></div><div><dt>تاريخ الصادر</dt><dd dir="ltr">{value(book, 'out_date')}</dd></div></>}
      </> : <><div><dt>رقم الوارد</dt><dd dir="ltr">{value(book, 'in_number') || value(book, 'number')}</dd></div><div><dt>تاريخ الورود</dt><dd dir="ltr">{value(book, 'in_date') || value(book, 'date')}</dd></div></>}</dl>
    </header>
    {!reply && <p className="paper-from">من: {value(book, 'source')}{value(book, 'source_number') && <> • العدد <span dir="ltr">{value(book, 'source_number')}</span></>}{value(book, 'source_date') && <> في <span dir="ltr">{value(book, 'source_date')}</span></>}</p>}
    {reply && value(book, 'from_box') && <p className="paper-from">{value(book, 'type') === 'مذكرة' ? 'مذكرة داخلية' : 'كتاب داخلي'}{value(book, 'to') && <> • إلى: {value(book, 'to')}</>}</p>}
    <h3>م/ {book.name}</h3>
    {reply && value(book, 'body') && <p className="paper-body">{value(book, 'body')}</p>}
    {margins.length > 0 && <div className="paper-margins">{margins.map(m => <figure key={m.id}><img src={m.image} alt={`هامش بخط يد ${m.signer_name}`}/><figcaption>هامش {m.signer_name} • {when(m.created_at)}</figcaption></figure>)}</div>}
    {(stamps.length > 0 || signs.length > 0) && <footer className="paper-foot">
      {stamps.map(s => <div key={s.id} className="stamp" role="img" aria-label={`ختم ${s.signer_name}`}><span>بلدية الموصل</span><strong>{s.signer_name}</strong><span dir="ltr">{reply ? value(book, 'out_number') || value(book, 'reply_number') : value(book, 'in_number')}</span><span dir="ltr">{s.created_at.slice(0, 10)}</span></div>)}
      {signs.map(s => <div key={s.id} className="saved-signature"><img src={s.image} alt={`توقيع ${s.signer_name}`}/><strong>{s.signer_name}</strong><small>{when(s.created_at)}</small></div>)}
    </footer>}
  </article>;
}
