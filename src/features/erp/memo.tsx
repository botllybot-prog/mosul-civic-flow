import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Download, FileText, Loader2, Paperclip, PenLine, Reply, Save, Send, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { type ERPData, type RecordRow, dwellMinutes, duration, value } from './model';
import { DIRECTOR, REGISTRY, answersTo, canRegistryRefer, internalForwardUnits, memoRole, memoTargets, stageLabels } from './mail-rules';
import { Paper, PickUnits, splitUnits, readable, today, when } from './paper';
import { SignatureCanvas } from './signature';
import { MarginEditor } from './margin-editor';
import { RegistryReferral } from './registry-referral';
import { ExternalReferral } from './external-referral';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/** What the letter form starts from: an existing draft, a letter being answered, or a book to attach. */
export type MemoForm = { draft?: RecordRow; replyTo?: RecordRow; linked?: RecordRow; reminderTo?: RecordRow; directorMemo?: boolean };

const isLetter = (book: RecordRow) => value(book, 'parent_id') !== '' || value(book, 'from_box') !== '';
const numberOf = (book: RecordRow) => value(book, 'in_number') || value(book, 'number');
const box = (id: string, name: string): RecordRow => ({ id, kind: 'box', name, payload: {}, sector_id: null, created_at: '' });

export function MemoCompose({ data, form, onDone }: { data: ERPData; form: MemoForm; onDone: (id: string, recipient?: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const draft = form.draft;
  const replyTo = form.replyTo ?? (draft ? data.records.find(r => r.id === value(draft, 'reply_to')) : undefined);
  const serial = useQuery({ queryKey: ['memo-serial'], enabled: !draft, staleTime: 0, gcTime: 0, queryFn: async () => (await supabase.rpc('memo_next_number')).data ?? '' });
  const linkable = data.records.filter(r => r.kind === 'book' && r.id !== draft?.id && r.id !== replyTo?.id && value(r, 'stage') !== 'memo_draft').reverse();
  return <>
    <DialogTitle className="text-right">{form.directorMemo ? 'مذكرة داخلية من المدير' : form.reminderTo ? `تذكير إلى ${form.reminderTo.name}` : replyTo ? `الإجابة على: ${replyTo.name}` : draft ? 'تعديل الكتاب' : 'كتاب أو مذكرة جديدة'}</DialogTitle>
    <DialogDescription className="text-right">{form.linked ? 'هذه إعادة توجيه داخلية للكتاب المرفق. بعد الحفظ وقّعه ثم حدّد المدير أو الشؤون الإدارية أو أي قطاع أو قسم.' : 'يصدر باسم صفحتكم وبعددها وتاريخها. بعد الحفظ وقّعه ثم حدّد الجهات التي تستلمه.'}</DialogDescription>
    <form className="mail-form" onSubmit={async e => {
      e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); const text = (k: string) => String(f.get(k) ?? '');
      const linked = text('linked');
      const { data: id, error } = await supabase.rpc('memo_save', {
        // The database takes null for "no draft yet", "not an answer" and "nothing attached"; the generated types list them as text.
        _id: (draft?.id ?? null) as string, _kind: text('kind'), _subject: text('subject'), _body: text('body'), _number: text('number'), _date: text('date'),
        _reply_to: (replyTo?.id ?? null) as string, _linked: (linked || null) as string });
      setBusy(false);
      if (error || !id) { toast.error(readable(error?.message ?? '')); return; }
      toast.success('حُفظ الكتاب؛ وقّعه ثم أرسله'); await onDone(id, text('recipient') || undefined);
    }}>
      {form.reminderTo && <p className="text-primary">إلى: {form.reminderTo.name}</p>}
      {form.directorMemo ? <><input type="hidden" name="kind" value="مذكرة"/><label className="field">إلى القسم أو القطاع<select aria-label="إلى القسم أو القطاع" name="recipient" required defaultValue=""><option value="">اختر الجهة</option><option value={REGISTRY}>الشؤون الإدارية</option>{data.records.filter(unit => unit.kind === 'department' || unit.kind === 'sector').map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label></> : <label className="field">النوع<select name="kind" defaultValue={draft ? value(draft, 'type') : form.reminderTo ? 'مذكرة' : 'كتاب'}><option>كتاب</option><option>مذكرة</option></select></label>}
      <label className="field">{form.directorMemo ? 'عنوان المذكرة' : 'الموضوع'}<input name="subject" required maxLength={200} defaultValue={draft?.name ?? (form.reminderTo ? `تذكير بشأن الإجابة — ${form.reminderTo.name}` : replyTo ? `جواب: ${replyTo.name}` : '')}/></label>
      <label className="field">{form.directorMemo ? 'محتوى المذكرة' : form.reminderTo ? 'نص التذكير' : 'نص الكتاب'}<textarea name="body" rows={5} maxLength={4000} required={Boolean(form.reminderTo || form.directorMemo)} defaultValue={draft ? value(draft, 'body') : ''}/></label>
      <label className="field">العدد<input key={serial.data ?? ''} name="number" dir="ltr" maxLength={30} defaultValue={draft ? value(draft, 'reply_number') : serial.data ?? ''} placeholder="تلقائي"/></label>
      <label className="field">التاريخ<input name="date" type="date" required defaultValue={draft ? value(draft, 'reply_date') : today()}/></label>
      <label className="field">إرفاق كتاب آخر معه<select name="linked" defaultValue={form.linked?.id ?? (draft ? value(draft, 'linked_id') : '')}><option value="">بدون كتاب مرفق</option>{linkable.map(b => <option key={b.id} value={b.id}>{numberOf(b)} • {b.name}</option>)}</select></label>
      <Button disabled={busy}>{busy ? <Loader2 className="animate-spin"/> : <Save/>}حفظ الكتاب</Button>
    </form>
  </>;
}

export function MemoWorkspace({ book, data, mine, now, refresh, onOpen, onCompose, reminderTo, initialTarget, viewingBox }: { book: RecordRow; data: ERPData; mine: string | null; now: number; refresh: () => Promise<void>; onOpen: (id: string) => void; onCompose: (form: MemoForm) => void; reminderTo?: RecordRow; initialTarget?: string; viewingBox?: string }) {
  const books = data.records.filter(r => r.kind === 'book');
  const units = data.records.filter(r => r.kind === 'sector' || r.kind === 'department');
  const stage = value(book, 'stage');
  const role = memoRole(book, mine, data.movements);
  const [busy, setBusy] = useState('');
  const [sign, setSign] = useState<'signature' | 'margin' | null>(null);
  const [targets, setTargets] = useState<string[]>(reminderTo ? [reminderTo.id] : initialTarget ? [initialTarget] : []);
  const me = units.find(u => u.id === mine);
  const [signer, setSigner] = useState(me ? value(me, 'manager') : '');
  const fileInput = useRef<HTMLInputElement>(null);
  const sigs = (id: string) => data.signatures.filter(s => s.book_id === id);
  const signed = sigs(book.id).some(s => s.kind === 'signature' && s.user_id === data.userId);
  const original = books.find(b => b.id === value(book, 'reply_to'));
  const linked = books.find(b => b.id === value(book, 'linked_id'));
  const forwarding = Boolean(linked);
  const forwardUnits = forwarding ? internalForwardUnits(units) : units;
  const answers = answersTo(book, books);
  const attachments = data.attachments.filter(a => a.book_id === book.id);
  const movements = data.movements.filter(m => m.book_id === book.id);
  const registryReferral = canRegistryRefer(book, mine, data.roles.some(r => r.role === 'admin'), viewingBox ?? mine ?? '', movements);
  const previousRecipients = new Set(movements.filter(m => m.station === 'memo').map(m => m.unit_id));
  const allowed = new Set(mine ? memoTargets(mine, [DIRECTOR, REGISTRY, ...units.map(u => u.id)]) : []);
  const pick = (items: RecordRow[]) => items.filter(u => allowed.has(u.id));

  async function run(label: string, action: () => PromiseLike<{ error: { message: string } | null }>, done: string) {
    setBusy(label); const { error } = await action(); setBusy('');
    if (error) { toast.error(readable(error.message)); return false; }
    toast.success(done); await refresh(); return true;
  }
  const saveInk = (image: string) => {
    if (!sign) return;
    if (!signer.trim()) { toast.error('أدخل اسم الموقّع'); return; }
    const kind = sign; setSign(null);
    void run('sign', () => supabase.from('book_signatures').insert({ book_id: book.id, user_id: data.userId, signer_name: signer.trim(), image, kind }), kind === 'margin' ? 'أضيف الهامش إلى الكتاب' : 'أضيف التوقيع إلى الكتاب');
  };
  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error('حجم المرفق أكبر من 10 ميغابايت'); return; }
    const extension = /\.([a-zA-Z0-9]{1,8})$/.exec(file.name)?.[1] ?? 'bin';
    const path = `${book.id}/${crypto.randomUUID()}.${extension}`;
    setBusy('upload');
    const stored = await supabase.storage.from('book-attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
    const saved = stored.error ? stored : await supabase.from('book_attachments').insert({ book_id: book.id, user_id: data.userId, file_name: file.name.slice(0, 150), path, size_bytes: file.size });
    setBusy(''); if (fileInput.current) fileInput.current.value = '';
    if (saved.error) { toast.error('تعذر رفع المرفق'); return; }
    toast.success('أضيف المرفق إلى الكتاب'); await refresh();
  }
  async function download(path: string) {
    const { data: link, error } = await supabase.storage.from('book-attachments').createSignedUrl(path, 300);
    if (error || !link) { toast.error('تعذر فتح المرفق'); return; }
    window.open(link.signedUrl, '_blank', 'noopener');
  }
  const spin = (label: string, icon: React.ReactNode) => busy === label ? <Loader2 className="animate-spin"/> : icon;

  if (sign) return <>
    <DialogTitle className="text-right">{sign === 'margin' ? 'هامش على الكتاب' : 'توقيع الكتاب'}</DialogTitle>
    <DialogDescription className="text-right">{sign === 'margin' ? 'هامش الجهة المستلمة' : 'وقّع مباشرة على الشاشة.'}</DialogDescription>
    <label className="field">اسم الموقّع وصفته<input value={signer} onChange={e => setSigner(e.target.value)} placeholder="مثال: مسؤول القسم" maxLength={80}/></label>
    {sign === 'margin' && mine === DIRECTOR ? <MarginEditor onSave={saveInk}/> : <SignatureCanvas key={sign} tall={sign === 'margin'} ink={sign === 'margin' ? '--blue' : '--foreground'} label={sign === 'margin' ? 'مساحة كتابة الهامش' : 'مساحة التوقيع المباشر'} saveLabel={sign === 'margin' ? 'إضافة الهامش' : 'اعتماد التوقيع'} onSave={saveInk}/>}
    <Button variant="ghost" onClick={() => setSign(null)}>رجوع إلى الكتاب</Button>
  </>;

  return <>
    <DialogTitle className="text-right">{book.name}</DialogTitle>
    <DialogDescription className="text-right">{value(book, 'type') === 'مذكرة' ? 'مذكرة داخلية' : 'كتاب داخلي'} • العدد <span dir="ltr">{value(book, 'reply_number')}</span> • من {value(book, 'source')}</DialogDescription>
    <div className="mail-work">
      <div className="mail-papers">
        <Paper book={book} signatures={sigs(book.id)} reply label={`${value(book, 'type')} ${value(book, 'source')}`}/>
        {original && <div className="contents"><p className="paper-link"><Reply/>جواباً على الكتاب</p><Paper book={original} signatures={sigs(original.id)} reply={isLetter(original)} label="الكتاب المجاب عليه"/></div>}
        {linked && <div className="contents"><p className="paper-link"><Paperclip/>كتاب مرفق</p><Paper book={linked} signatures={sigs(linked.id)} reply={isLetter(linked)} label="الكتاب المرفق"/></div>}
      </div>
      <aside className="mail-side">
        <section className="mail-actions" aria-label="الإجراء المطلوب">
          <h3>{stageLabels[stage] ?? value(book, 'status')}</h3>
          {role === null && <p>{stage === 'memo' ? `بانتظار اطلاع: ${value(book, 'department')}.` : stage === 'memo_done' ? 'اطلعت كل الجهات الموجَّه إليها على الكتاب.' : 'مسودة لدى الجهة التي أعدّتها.'}</p>}
          {role === 'draft' && <>
            <p>وقّع الكتاب، ثم حدّد الجهات التي تستلمه؛ يمكن اختيار المدير أو أكثر من قسم وقطاع.</p>
            <div className="mail-buttons">
              {!signed && <Button variant="outline" disabled={busy !== ''} onClick={() => onCompose({ draft: book })}><PenLine/>تعديل الكتاب</Button>}
              <Button variant="outline" disabled={busy !== ''} onClick={() => setSign('signature')}>{signed ? <Check/> : <PenLine/>}{signed ? 'تم التوقيع' : 'توقيع الكتاب'}</Button>
            </div>
            <form className="mail-form" onSubmit={e => { e.preventDefault(); void run('send', () => supabase.rpc('memo_send', { _id: book.id, _targets: targets }), targets.length > 1 ? `أُرسل الكتاب إلى ${targets.length} جهات` : 'أُرسل الكتاب إلى الجهة المحددة'); }}>
              {reminderTo ? <p className="text-primary">تذكير موجَّه إلى: {reminderTo.name}</p> : initialTarget ? <label className="field">إلى القسم أو القطاع<select value={targets[0] ?? ''} onChange={event => setTargets(event.target.value ? [event.target.value] : [])}><option value="">اختر الجهة</option><option value={REGISTRY}>الشؤون الإدارية</option>{units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label> : <PickUnits legend="موجَّه إلى" picked={targets} onChange={setTargets} subs={forwarding ? [] : pick(splitUnits(units).subs)} groups={[
                { label: 'الإدارة', items: pick([box(DIRECTOR, 'المدير'), box(REGISTRY, 'الشؤون الإدارية')]) },
                { label: 'الأقسام', items: pick(splitUnits(forwardUnits).departments) },
                { label: 'القطاعات', items: pick(splitUnits(forwardUnits).sectors) },
              ]}/>}
              <Button disabled={busy !== '' || !signed || targets.length === 0}>{spin('send', <Send/>)}{reminderTo ? 'إرسال التذكير' : targets.length > 1 ? `إرسال إلى ${targets.length} جهات` : 'إرسال الكتاب'}</Button>
              {!signed ? <small>وقّع الكتاب أولاً لتفعيل الإرسال.</small> : targets.length === 0 && <small>حدّد جهة واحدة على الأقل.</small>}
            </form>
          </>}
          {role === 'received' && <>
            <p>وصلكم هذا الكتاب من {value(book, 'source')}. يمكنكم الإجابة عليه، أو إعادة توجيهه داخلياً إلى المدير أو الشؤون الإدارية أو أي قطاع أو قسم، أو حفظه بعد الاطلاع.</p>
            <Button disabled={busy !== ''} onClick={() => onCompose({ replyTo: book })}><Reply/>الإجابة على الكتاب</Button>
            <Button variant="outline" disabled={busy !== ''} aria-label="إعادة توجيه الكتاب داخلياً" onClick={() => onCompose({ linked: book })}><Send/>إعادة توجيه داخلي</Button>
            <Button variant="outline" disabled={busy !== ''} onClick={() => setSign('margin')}><PenLine/>{mine === DIRECTOR ? 'كتابة هامش' : 'هامش بخط اليد'}</Button>
            <Button variant="outline" disabled={busy !== ''} onClick={() => void run('close', () => supabase.rpc('memo_close', { _id: book.id }), 'حُفظ الكتاب بعد الاطلاع')}>{spin('close', <Check/>)}تم الاطلاع والحفظ</Button>
          </>}
        </section>
        {registryReferral && <RegistryReferral book={book} units={units.filter(unit => !previousRecipients.has(unit.id))} busy={busy !== ''} onSend={targets => run('refer', () => supabase.rpc('registry_refer_many', { _book: book.id, _units: targets }), `أُحيل الكتاب إلى ${targets.length} جهات`)}/>}
        {!registryReferral && (mine === REGISTRY || data.roles.some(r => r.role === 'admin')) && <Tabs defaultValue="book" dir="rtl"><TabsList className="grid w-full grid-cols-2"><TabsTrigger value="book">الكتاب</TabsTrigger><TabsTrigger value="external">إرسال خارجي</TabsTrigger></TabsList><TabsContent value="external"><ExternalReferral book={book}/></TabsContent></Tabs>}
        {answers.length > 0 && <section className="mail-attachments" aria-label="الأجوبة الواصلة"><h3><Reply/>الأجوبة الواصلة <span className="count-label">{answers.length}</span></h3>
          <ul>{answers.map(a => <li key={a.id}><button onClick={() => onOpen(a.id)} aria-label={`فتح جواب ${value(a, 'source')}`}><FileText/><span>{value(a, 'source')}: {a.name}</span><small dir="ltr">{value(a, 'reply_number')}</small></button></li>)}</ul>
        </section>}
        <section className="mail-attachments" aria-label="المرفقات">
          <h3><Paperclip/>المرفقات <span className="count-label">{attachments.length}</span></h3>
          {attachments.length === 0 && <p>لا توجد مرفقات.</p>}
          <ul>{attachments.map(a => <li key={a.id}><button onClick={() => void download(a.path)} aria-label={`تنزيل ${a.file_name}`}><Download/><span>{a.file_name}</span><small>{Math.max(1, Math.round(a.size_bytes / 1024))} ك.ب</small></button></li>)}</ul>
          {role !== null && <><input ref={fileInput} type="file" className="sr-only" aria-label="اختيار مرفق" onChange={e => void upload(e.target.files?.[0])}/><Button variant="outline" size="sm" disabled={busy !== ''} onClick={() => fileInput.current?.click()}>{spin('upload', <Upload/>)}إضافة مرفق</Button></>}
        </section>
        {movements.length > 0 && <section aria-label="حركة الكتاب"><h3>حركة الكتاب</h3><div className="movement-list">{movements.map(m => <div key={m.id}><Check size={16}/><strong>{m.department}</strong><span>{duration(dwellMinutes(m.entered_at, m.left_at, now))}</span><small>{when(m.entered_at)}{m.left_at ? ' • اطلعت' : ' • لم تطلع بعد'}</small></div>)}</div></section>}
      </aside>
    </div>
  </>;
}
