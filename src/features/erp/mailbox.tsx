import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, Bell, Clock3, Percent, TriangleAlert, Building2, Check, ChevronLeft, Download, FilePlus2, FileText, Inbox, LayoutDashboard, Loader2, LogOut, Paperclip, PenLine, Reply, Save, Send, Stamp, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { type ERPData, type RecordRow, type Signature, dwellMinutes, duration, value } from './model';
import { DIRECTOR, REGISTRY, boxOfMovement, boxesOfBook, boxStats, cleanUnitDisplayData, repliesAtDirector, canActOn, handledBy, inboxOf, minutesInBox, myBox, repliesOf, replyOf, rootBooks, isMemo, sentBy, stageLabels, stageSteps, toggleAll, toggleTarget, unseenIn } from './mail-rules';
import { UnitsPanel } from './accounts';
import { UnitFleet } from './unit-fleet';
import { StorePanel } from './store';
import { isStore } from './store-rules';
import { SignatureCanvas } from './signature';
import { MarginEditor } from './margin-editor';
import { Paper, PickUnits, splitUnits, boxName, readable, today, when } from './paper';
import { MemoCompose, MemoWorkspace, type MemoForm } from './memo';
import { RegistryReferral } from './registry-referral';
import { ExternalReferral } from './external-referral';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
export { boxName };

type Tab = 'inbox' | 'handled' | 'sent' | 'archive' | 'all';
type SignTarget = { bookId: string; kind: 'signature' | 'margin'; title: string };

export function Mailbox({ data, box, openBook, compose = false }: { data: ERPData; box: string; openBook?: string; compose?: boolean }) {
  data = cleanUnitDisplayData(data);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const admin = data.roles.some(r => r.role === 'admin');
  const mine = myBox(admin, data.account);
  const books = data.records.filter(r => r.kind === 'book');
  const units = data.records.filter(r => r.kind === 'sector' || r.kind === 'department');
  const name = boxName(box, data.records);
  const unitRecord = units.find(u => u.id === box);
  const topUnit = unitRecord && (unitRecord.kind === 'sector' || !unitRecord.sector_id) ? unitRecord : undefined;
  const allowed = Boolean(name) && (admin || mine === box || (mine !== null && unitRecord?.sector_id === mine));
  const [tab, setTab] = useState<Tab>('inbox');
  const [activeId, setActiveId] = useState<string | null>(openBook ?? null);
  const [composing, setComposing] = useState(compose);
  const [memoForm, setMemoForm] = useState<MemoForm | null>(null);
  const [reminder, setReminder] = useState<{ bookId: string; unit: RecordRow } | null>(null);
  const sent = sentBy(box, books);
  const [bell, setBell] = useState(false);
  const [now, setNow] = useState(Date.now());
  const inbox = inboxOf(box, books, data.movements);
  const handled = handledBy(box, books, data.movements);
  const archived = rootBooks(books).filter(b => value(b, 'stage') === 'archived');
  const fresh = unseenIn(box, books, data.movements);
  const freshIds = new Set(fresh.map(m => m.book_id));
  const previous = useRef(fresh.length);
  const stats = boxStats(box, books, data.movements, now);
  const sections = topUnit ? units.filter(u => u.kind === 'department' && u.sector_id === topUnit.id) : [];
  const lagging = sections.map(section => ({ section, stats: boxStats(section.id, books, data.movements, now) })).filter(x => x.stats.slowest);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['municipality-erp'] });
  const canRegister = box === REGISTRY && (admin || mine === REGISTRY);
  const showArchive = box === REGISTRY || box === DIRECTOR;

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  useEffect(() => { setTab('inbox'); setActiveId(openBook ?? null); }, [box, openBook]);
  useEffect(() => {
    if (fresh.length > previous.current) toast.info(`وصل بريد جديد إلى ${name}`);
    previous.current = fresh.length;
  }, [fresh.length, name]);

  async function open(book: RecordRow) {
    setBell(false);
    setActiveId(book.id);
    const movement = fresh.find(m => m.book_id === book.id);
    if (movement && mine === box) {
      await supabase.rpc('mark_movement_seen', { _movement: movement.id });
      await refresh();
    }
  }

  const tabs: { id: Tab; label: string; items: RecordRow[] }[] = [
    { id: 'inbox', label: 'البريد الوارد', items: inbox },
    { id: 'handled', label: 'المحال والمنجز', items: showArchive ? handled.filter(b => value(b, 'stage') !== 'archived') : handled },
    { id: 'sent', label: 'كتب ومذكرات صادرة', items: sent },
    ...(showArchive ? [{ id: 'archive' as const, label: 'أرشيف الوارد والصادر', items: archived }] : []),
    ...(admin && box === DIRECTOR ? [{ id: 'all' as const, label: 'كل الكتب', items: rootBooks(books) }] : []),
  ];
  const current = tabs.find(t => t.id === tab) ?? tabs[0];
  const active = books.find(b => b.id === activeId);

  return <div className="mail-shell" dir="rtl">
    <header className="mail-top">
      <div className="mail-brand"><span className="municipal-mark"><Building2 strokeWidth={1.4}/><span>بلدية الموصل</span></span><div><small>{box === REGISTRY ? 'قسم الإدارية' : box === DIRECTOR ? 'إدارة البلدية' : units.find(u => u.id === box)?.kind === 'sector' ? 'صفحة القطاع' : 'صفحة القسم'}</small><h1>{name || 'صفحة غير موجودة'}</h1></div></div>
      <div className="mail-tools">
        {admin && <label className="mail-switch">الانتقال إلى<select aria-label="الانتقال إلى صفحة قسم أو قطاع" value={box} onChange={e => void navigate({ to: '/unit/$unitId', params: { unitId: e.target.value } })}><option value={DIRECTOR}>مكتب المدير</option><option value={REGISTRY}>الإدارية • الوارد والصادر</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
        <div className="mail-bell"><Button variant="outline" size="icon" aria-label={`إشعارات البريد${fresh.length ? `، ${fresh.length} جديد` : ''}`} aria-expanded={bell} onClick={() => setBell(!bell)}><Bell/>{fresh.length > 0 && <b>{fresh.length}</b>}</Button>
          {bell && <div className="mail-bell-panel"><strong>إشعارات البريد</strong>{fresh.length === 0 && <p>لا يوجد بريد جديد.</p>}{fresh.map(m => { const book = books.find(b => b.id === m.book_id); return book ? <button key={m.id} onClick={() => void open(book)}><span>كتاب محال إليكم: {book.name}</span><small>{when(m.entered_at)}</small></button> : null; })}</div>}
        </div>
        {admin && <Button variant="outline" asChild><Link to="/$section" params={{ section: 'overview' }}><LayoutDashboard/>لوحة المدير</Link></Button>}
        <Button variant="ghost" onClick={() => void supabase.auth.signOut().then(() => navigate({ to: '/' }))}><LogOut/>خروج</Button>
      </div>
    </header>
    <main className="mail-main">
      {!allowed ? <p className="empty-state">{name ? 'هذه الصفحة خاصة بحساب القسم أو القطاع صاحب البريد.' : 'لم يعد هذا القسم موجوداً.'}{mine && <> <Link className="text-primary underline" to="/unit/$unitId" params={{ unitId: mine }}>العودة إلى صفحتي</Link></>}</p> : <>
        <div className="mail-summary" aria-label="ملخص العمل">
          <div><Inbox/><span>البريد الوارد<small>{stats.waiting} بانتظار الإجراء{fresh.length ? ` • ${fresh.length} جديد` : ''}</small></span><strong>{stats.received}</strong></div>
          <div><Send/><span>الصادر<small>{box === DIRECTOR ? 'كتب أحالها المدير' : box === REGISTRY ? 'كتب صدرت وأُرشفت' : 'كتب جديدة أعدّتها الجهة'}</small></span><strong>{stats.outgoing}</strong></div>
          <div><Percent/><span>نسبة الإنجاز<small>{stats.done} من {stats.received} معاملة</small></span><strong>{stats.percent}%</strong></div>
          <div><Clock3/><span>متوسط وقت المعاملة<small>مدة بقاء الكتاب هنا</small></span><strong className="is-text">{stats.received ? duration(stats.averageMinutes) : '—'}</strong></div>
          {data.account && <p>الحساب: <span dir="ltr">{data.account.email}</span></p>}
        </div>
        {(stats.slowest || lagging.length > 0) && <div className="mail-delay" role="status"><TriangleAlert/><div><strong>موضع التأخير</strong>
          {stats.slowest && <p>أقدم معاملة معلقة هنا منذ {duration(stats.slowest.minutes)}: <button onClick={() => { const slow = stats.slowest; if (slow) void open(slow.book); }}>{stats.slowest.book.name}</button></p>}
          {lagging.map(({ section, stats: s }) => <p key={section.id}>{section.name}: {s.waiting} كتاب معلق، أقدمها منذ {s.slowest ? duration(s.slowest.minutes) : ''} • <Link to="/unit/$unitId" params={{ unitId: section.id }}>دخول الشعبة</Link></p>)}
        </div></div>}
        <div className="mail-bar">
          {box === REGISTRY && <div className="mail-buttons">{units.filter(unit => value(unit, 'parent') === REGISTRY).map(unit => <Button key={unit.id} variant="outline" asChild><Link to="/unit/$unitId" params={{ unitId: unit.id }}><Building2/>{unit.name}</Link></Button>)}</div>}
          <div className="mail-tabs" role="tablist">{tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}<span>{t.items.length}</span></button>)}</div>
          <div className="mail-buttons">{admin && unitRecord && mine === DIRECTOR && <Button onClick={() => setMemoForm({ reminderTo: unitRecord })}><Bell/>إرسال تذكير</Button>}{mine === box && <Button variant={canRegister ? 'outline' : 'default'} onClick={() => setMemoForm({})}><PenLine/>كتاب أو مذكرة جديدة</Button>}{canRegister && <Button onClick={() => setComposing(true)}><FilePlus2/>تسجيل كتاب وارد</Button>}</div>
        </div>
        <ul className="mail-list">{(current?.items ?? []).map(book => { const reply = replyOf(book, books); const waitingAt = data.movements.filter(m => m.book_id === book.id && !m.left_at); const movement = waitingAt.find(m => boxOfMovement(m) === box) ?? waitingAt[0]; return <li key={book.id} className={freshIds.has(book.id) && tab === 'inbox' ? 'is-new' : ''}><button onClick={() => void open(book)} aria-label={`فتح الكتاب ${book.name}`}>
          <span className="mail-number"><FileText/><span dir="ltr">{value(book, 'in_number') || value(book, 'number')}</span></span>
          <span className="mail-subject"><strong>{book.name}</strong><small>{tab === 'sent' ? `إلى: ${value(book, 'to') || 'لم تُحدَّد الجهات بعد'}` : isMemo(book) ? `${value(book, 'type')} من ${value(book, 'source')}` : value(book, 'source')}{reply && value(reply, 'out_number') ? ` • صادر ${value(reply, 'out_number')}` : ''}</small></span>
          <span className="mail-stage">{freshIds.has(book.id) && tab === 'inbox' && <em>جديد</em>}{value(book, 'priority') === 'عاجل' && <em className="urgent">عاجل</em>}<span>{box === DIRECTOR && repliesAtDirector(book, data.movements) ? 'أجوبة واصلة • بانتظار بقية الجهات' : stageLabels[value(book, 'stage')] ?? value(book, 'status')}</span></span>
          <span className="mail-time">{tab === 'inbox' && movement ? `منذ ${duration(dwellMinutes(movement.entered_at, null, now))}` : tab === 'handled' ? `استغرقت ${duration(minutesInBox(box, book.id, data.movements, now))}` : movement ? `لدى ${waitingAt.length > 1 ? value(book, 'department') : movement.department}` : value(book, 'date')}</span><ChevronLeft/>
        </button></li>; })}</ul>
        {!(current?.items.length) && <p className="empty-state">{tab === 'inbox' ? 'لا يوجد بريد وارد بانتظار الإجراء.' : 'لا توجد كتب هنا حالياً.'}</p>}
        {unitRecord && isStore(unitRecord) && <StorePanel unit={unitRecord} canEdit={admin || mine === box} admin={admin}/>}
        {topUnit && (admin || mine === box) && <UnitsPanel data={data} root={topUnit} now={now}/>}
        {unitRecord && <UnitFleet data={data} unit={unitRecord}/>}
      </>}
    </main>
    <Dialog open={Boolean(active)} onOpenChange={o => { if (!o) setActiveId(null); }}><DialogContent dir="rtl" className="mail-dialog">{active && (isMemo(active) ? <MemoWorkspace key={active.id} book={active} data={data} viewingBox={box} mine={mine} now={now} refresh={refresh} onOpen={setActiveId} {...(reminder?.bookId === active.id ? { reminderTo: reminder.unit } : {})} onCompose={form => { setActiveId(null); setMemoForm(form); }}/> : <Workspace key={active.id} book={active} data={data} admin={admin} mine={mine} now={now} refresh={refresh} onMemo={source => { setActiveId(null); setMemoForm({ linked: source ?? active }); }}/>)}</DialogContent></Dialog>
    <Dialog open={memoForm !== null} onOpenChange={o => { if (!o) setMemoForm(null); }}><DialogContent dir="rtl" className="max-h-[90vh] overflow-auto">{memoForm && <MemoCompose data={data} form={memoForm} onDone={async id => { setReminder(memoForm.reminderTo ? { bookId: id, unit: memoForm.reminderTo } : null); setMemoForm(null); await refresh(); setTab('sent'); setActiveId(id); }}/>}</DialogContent></Dialog>
    <Dialog open={composing} onOpenChange={setComposing}><DialogContent dir="rtl" className="max-h-[90vh] overflow-auto"><DialogTitle className="text-right">تسجيل كتاب وارد</DialogTitle><DialogDescription className="text-right">يأخذ الكتاب رقماً تسلسلياً وتاريخ اليوم، ويمكن تغييرهما يدوياً.</DialogDescription>{composing && <Compose onDone={async id => { setComposing(false); await refresh(); setActiveId(id); }}/>}</DialogContent></Dialog>
  </div>;
}

function Compose({ onDone }: { onDone: (id: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const serial = useQuery({ queryKey: ['book-serial', 'in_number'], queryFn: async () => (await supabase.rpc('next_book_serial', { _field: 'in_number' })).data ?? '', staleTime: 0, gcTime: 0 });
  return <form className="space-y-4" onSubmit={async e => {
    e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); const text = (k: string) => String(f.get(k) ?? '');
    const { data, error } = await supabase.rpc('register_incoming', { _subject: text('subject'), _source: text('source'), _source_number: text('source_number'), _source_date: text('source_date'), _in_number: text('in_number'), _in_date: text('in_date'), _priority: text('priority') });
    setBusy(false);
    if (error || !data) { toast.error(readable(error?.message ?? '')); return; }
    toast.success('تم تسجيل الكتاب في الوارد'); await onDone(data);
  }}>
    <label className="field">موضوع الكتاب<input name="subject" required maxLength={200}/></label>
    <label className="field">الجهة المرسلة<input name="source" required maxLength={150} defaultValue="وزارة الإعمار والإسكان والبلديات"/></label>
    <div className="grid grid-cols-2 gap-4">
      <label className="field">عدد كتاب الجهة<input name="source_number" dir="ltr" maxLength={40}/></label>
      <label className="field">تاريخ كتاب الجهة<input name="source_date" type="date"/></label>
      <label className="field">رقم الوارد التسلسلي<input key={serial.data ?? ''} name="in_number" dir="ltr" maxLength={30} defaultValue={serial.data ?? ''} placeholder="تلقائي"/></label>
      <label className="field">تاريخ الورود<input name="in_date" type="date" defaultValue={today()} required/></label>
    </div>
    <label className="field">الأولوية<select name="priority" defaultValue="عادي"><option>عادي</option><option>عاجل</option></select></label>
    <Button className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin"/> : <Save/>}تسجيل في الوارد</Button>
  </form>;
}

function Workspace({ book, data, admin, mine, now, refresh, onMemo }: { book: RecordRow; data: ERPData; admin: boolean; mine: string | null; now: number; refresh: () => Promise<void>; onMemo: (source?: RecordRow) => void }) {
  const books = data.records.filter(r => r.kind === 'book');
  const units = data.records.filter(r => r.kind === 'sector' || r.kind === 'department');
  const stage = value(book, 'stage');
  const act = canActOn(book, admin, mine, data.movements);
  const everyHolder = boxesOfBook(book, data.movements);
  const earlyAtDirector = admin && repliesAtDirector(book, data.movements);
  const holders = stage === 'unit' ? everyHolder.filter(h => h !== DIRECTOR) : everyHolder;
  const holder = holders[0] ?? null;
  const unitTurn = act && stage === 'unit' && mine !== null && holders.includes(mine);
  const [early, setEarly] = useState(false);
  const [busy, setBusy] = useState('');
  const [sign, setSign] = useState<SignTarget | null>(null);
  const [targets, setTargets] = useState<string[]>([]);
  const unit = units.find(u => u.id === (stage === 'unit' ? (mine && holders.includes(mine) ? mine : holder) : value(book, 'unit_id')));
  const replies = repliesOf(book, books);
  const reply = stage === 'unit' ? replyOf(book, books, unit?.id) : replies[0];
  const allSigned = replies.length > 0 && replies.every(r => data.signatures.some(s => s.book_id === r.id && s.user_id === data.userId && s.kind === 'signature'));
  const many = replies.length > 1;
  const returned = replies.filter(r => !holders.includes(value(r, 'unit_id')));
  const sections = unit ? units.filter(u => u.kind === 'department' && u.sector_id === unit.id) : [];
  const [signer, setSigner] = useState(stage === 'unit' && unit ? value(unit, 'manager') : '');
  const fileInput = useRef<HTMLInputElement>(null);
  const sigs = (id: string) => data.signatures.filter(s => s.book_id === id);
  const signedByMe = (id: string | undefined) => Boolean(id) && data.signatures.some(s => s.book_id === id && s.user_id === data.userId && s.kind === 'signature');
  const stamped = (id: string | undefined) => data.signatures.some(s => s.book_id === id && s.kind === 'stamp');
  const replySigned = reply ? sigs(reply.id).some(s => s.kind === 'signature') : false;
  const attachments = data.attachments.filter(a => a.book_id === book.id);
  const movements = data.movements.filter(m => m.book_id === book.id);
  const stepIndex = stageSteps.findIndex(s => s.stage === stage);
  const serialField = stage === 'unit' && !reply ? 'reply_number' : stage === 'registry_out' ? 'out_number' : null;
  const serial = useQuery({ queryKey: ['book-serial', serialField, book.id], enabled: act && serialField !== null, staleTime: 0, gcTime: 0,
    queryFn: async () => (await supabase.rpc('next_book_serial', serialField === 'reply_number' && unit ? { _field: 'reply_number', _unit: unit.id } : { _field: serialField ?? 'out_number' })).data ?? '' });

  async function run(label: string, action: () => PromiseLike<{ error: { message: string } | null }>, done: string) {
    setBusy(label); const { error } = await action(); setBusy('');
    if (error) { toast.error(readable(error.message)); return false; }
    toast.success(done); await refresh(); return true;
  }
  const saveInk = (image: string) => {
    if (!sign) return;
    if (!signer.trim()) { toast.error('أدخل اسم الموقّع'); return; }
    const target = sign; setSign(null);
    void run('sign', () => supabase.from('book_signatures').insert({ book_id: target.bookId, user_id: data.userId, signer_name: signer.trim(), image, kind: target.kind }), target.kind === 'margin' ? 'أضيف الهامش إلى الكتاب' : 'أضيف التوقيع إلى الكتاب');
  };
  const stamp = (bookId: string, label: string) => run('stamp', () => supabase.from('book_signatures').insert({ book_id: bookId, user_id: data.userId, signer_name: label, image: 'stamp', kind: 'stamp' }), 'أضيف الختم إلى الكتاب');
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

  const signRows = (list: RecordRow[], labelled: boolean) => list.map(r => { const from = value(r, 'source'); return <div className="mail-reply-row" key={r.id}>
    {labelled && <strong>{from}</strong>}
    <div className="mail-buttons">
      <Button variant="outline" disabled={busy !== ''} aria-label={labelled ? `هامش على كتاب ${from}` : undefined} onClick={() => setSign({ bookId: r.id, kind: 'margin', title: 'هامش المدير' })}><PenLine/>هامش</Button>
      <Button variant="outline" disabled={busy !== ''} aria-label={labelled ? `${signedByMe(r.id) ? 'تم التوقيع' : 'توقيع المدير'} على كتاب ${from}` : undefined} onClick={() => setSign({ bookId: r.id, kind: 'signature', title: labelled ? `توقيع المدير على كتاب ${from}` : 'توقيع المدير على الكتاب الجديد' })}>{signedByMe(r.id) ? <Check/> : <PenLine/>}{signedByMe(r.id) ? 'تم التوقيع' : 'توقيع المدير'}</Button>
    </div>
  </div>; });

  if (sign) return <>
    <DialogTitle className="text-right">{sign.title}</DialogTitle>
    <DialogDescription className="text-right">{sign.kind === 'margin' ? 'هامش المدير على الكتاب' : 'وقّع مباشرة على الشاشة.'}</DialogDescription>
    <label className="field">اسم الموقّع وصفته<input value={signer} onChange={e => setSigner(e.target.value)} placeholder="مثال: مدير البلدية" maxLength={80}/></label>
    {sign.kind === 'margin' ? <MarginEditor key={sign.bookId} onSave={saveInk}/> : <SignatureCanvas key={sign.bookId} onSave={saveInk}/>}
    <Button variant="ghost" onClick={() => setSign(null)}>رجوع إلى الكتاب</Button>
  </>;

  return <>
    <DialogTitle className="text-right">{book.name}</DialogTitle>
    <DialogDescription className="text-right">رقم الوارد <span dir="ltr">{value(book, 'in_number') || value(book, 'number')}</span> • {value(book, 'source')}</DialogDescription>
    {stepIndex >= 0 && <ol className="mail-steps" aria-label="مراحل الكتاب">{stageSteps.map((s, i) => <li key={s.stage} className={i < stepIndex ? 'done' : i === stepIndex ? 'current' : ''} aria-current={i === stepIndex ? 'step' : undefined}><b>{i < stepIndex ? <Check/> : i + 1}</b><span>{s.label}</span><small>{s.detail}</small></li>)}</ol>}
    <div className="mail-work">
      <div className="mail-papers">
        <Paper book={book} signatures={sigs(book.id)}/>
        {replies.map(r => <div key={r.id} className="contents"><p className="paper-link"><Paperclip/>كتاب جديد مرفق بالكتاب الأصلي{many ? ` • ${value(r, 'source')}` : ''}</p><Paper book={r} signatures={sigs(r.id)} reply/></div>)}
      </div>
      <aside className="mail-side">
        <section className="mail-actions" aria-label="الإجراء المطلوب">
          <h3>{stageLabels[stage] ?? value(book, 'status')}</h3>
          {!act && !earlyAtDirector && <p>{stage === 'archived' ? 'اكتملت دورة الكتاب وحُفظ الوارد والصادر في الأرشيف.' : holder ? `الكتاب الآن لدى: ${value(book, 'department')}. تظهر الإجراءات لصاحب الدور فقط.` : 'هذا الكتاب مسجل خارج دورة البريد.'}</p>}
          {stage === 'unit' && (holders.length > 1 || earlyAtDirector) && <p className="mail-holders">أُحيل إلى أكثر من جهة، وبانتظار: {holders.map(h => units.find(u => u.id === h)?.name ?? '').join('، ')}. {value(book, 'early_replies') === 'true' ? 'يصل جواب كل جهة إلى المدير فور إنجازه، ويُغلق المسار بعد اكتمال كل الجهات.' : 'يعود الكتاب للمدير بعد أن تُكمل كل الجهات.'}</p>}
          {act && stage === 'registry_in' && <>
            <form className="mail-form" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run('number', () => supabase.rpc('update_incoming_number', { _book: book.id, _in_number: String(f.get('in_number')), _in_date: String(f.get('in_date')) }), 'حُفظ رقم وتاريخ الوارد'); }}>
              <label className="field">رقم الوارد<input name="in_number" dir="ltr" defaultValue={value(book, 'in_number')} required maxLength={30}/></label>
              <label className="field">تاريخ الورود<input name="in_date" type="date" defaultValue={value(book, 'in_date')} required/></label>
              <Button variant="outline" disabled={busy !== ''}>{spin('number', <Save/>)}حفظ الرقم والتاريخ</Button>
            </form>
            <div className="mail-buttons">
              <Button variant="outline" disabled={busy !== '' || stamped(book.id)} onClick={() => void stamp(book.id, 'الإدارية • الوارد')}>{spin('stamp', <Stamp/>)}{stamped(book.id) ? 'خُتم الكتاب' : 'ختم الوارد'}</Button>
              <Button variant="outline" disabled={busy !== ''} onClick={() => setSign({ bookId: book.id, kind: 'signature', title: 'توقيع شعبة الوارد' })}><PenLine/>توقيع</Button>
            </div>
            <Button disabled={busy !== ''} onClick={() => void run('send', () => supabase.rpc('send_to_director', { _book: book.id }), 'أُحيل الكتاب إلى المدير')}>{spin('send', <Send/>)}إحالة إلى المدير</Button>
            <RegistryReferral book={book} units={units} busy={busy !== ''} onSend={targets => run('refer', () => supabase.rpc('registry_refer_many', { _book: book.id, _units: targets }), `أُحيل الكتاب إلى ${targets.length} جهات`)}/>
          </>}
          {act && stage === 'director' && <>
            <p>اكتب هامشك على الكتاب، وقّع، ثم حدّد الأقسام والقطاعات المعنية؛ يمكن اختيار أكثر من جهة.</p>
            <div className="mail-buttons">
              <Button variant="outline" disabled={busy !== ''} onClick={() => setSign({ bookId: book.id, kind: 'margin', title: 'هامش المدير' })}><PenLine/>كتابة هامش</Button>
              <Button variant="outline" disabled={busy !== ''} onClick={() => setSign({ bookId: book.id, kind: 'signature', title: 'توقيع المدير' })}>{signedByMe(book.id) ? <Check/> : <PenLine/>}{signedByMe(book.id) ? 'تم التوقيع' : 'توقيع المدير'}</Button>
            </div>
            <form className="mail-form" onSubmit={e => { e.preventDefault(); void run('refer', () => supabase.rpc('director_refer_many', { _book: book.id, _units: targets, _early: early }), targets.length > 1 ? `أُحيل الكتاب إلى ${targets.length} جهات` : 'أُحيل الكتاب إلى الجهة المعنية'); }}>
              <PickUnits legend="إحالة إلى" picked={targets} onChange={setTargets} subs={splitUnits(units).subs} groups={[
                { label: 'الأقسام', items: splitUnits(units).departments },
                { label: 'القطاعات', items: splitUnits(units).sectors },
              ]}/>
              <label className="mail-early"><input type="checkbox" checked={early} onChange={e => setEarly(e.target.checked)}/><span>استلام جواب كل جهة فور إنجازها<small>يبقى مسار الكتاب مفتوحاً، ولا يُغلق إلا بعد اكتمال جميع الجهات.</small></span></label>
              <Button disabled={busy !== '' || !signedByMe(book.id) || targets.length === 0}>{spin('refer', <Send/>)}{targets.length > 1 ? `إحالة الكتاب إلى ${targets.length} جهات` : 'إحالة الكتاب'}</Button>
              {!signedByMe(book.id) ? <small>وقّع الكتاب أولاً لتفعيل الإحالة.</small> : targets.length === 0 && <small>حدّد جهة واحدة على الأقل.</small>}
            </form>
          </>}
          {unitTurn && <>
            <p>عالج الكتاب، ثم أنشئ ردكم الموقّع وأرسلوه إلى المدير، أو أعد توجيه الكتاب أو الرد داخلياً إلى المدير أو الشؤون الإدارية أو أي قطاع أو قسم عبر مراسلة مرفقة.</p>
            <form className="mail-form" key={reply?.id ?? serial.data ?? 'new'} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run('reply', () => supabase.rpc('save_reply', { _book: book.id, _subject: String(f.get('subject')), _body: String(f.get('body')), _number: String(f.get('number')), _date: String(f.get('date')) }), 'حُفظ الكتاب الجديد وأُرفق بالأصل'); }}>
              <label className="field">موضوع الكتاب الجديد<input name="subject" required maxLength={200} disabled={replySigned} defaultValue={reply?.name ?? `جواب: ${book.name}`}/></label>
              <label className="field">نص الكتاب<textarea name="body" rows={4} maxLength={4000} disabled={replySigned} defaultValue={reply ? value(reply, 'body') : ''}/></label>
              <label className="field">العدد<input name="number" dir="ltr" maxLength={30} disabled={replySigned} defaultValue={reply ? value(reply, 'reply_number') : serial.data ?? ''} placeholder="تلقائي"/></label>
              <label className="field">التاريخ<input name="date" type="date" disabled={replySigned} defaultValue={reply ? value(reply, 'reply_date') : today()} required/></label>
              {!replySigned && <Button variant="outline" disabled={busy !== ''}>{spin('reply', <Save/>)}{reply ? 'حفظ تعديل الكتاب الجديد' : 'إنشاء الكتاب الجديد'}</Button>}
            </form>
            {!reply && mine === unit?.id && sections.length > 0 && <form className="mail-form" onSubmit={e => { e.preventDefault(); void run('delegate', () => supabase.rpc('unit_delegate_many', { _book: book.id, _sections: targets }), targets.length > 1 ? `أُحيل الكتاب إلى ${targets.length} شعب` : 'أُحيل الكتاب إلى الشعبة'); }}>
              <PickUnits legend="أو أحِله إلى شعبكم لتعالجه" picked={targets} onChange={setTargets} groups={[{ label: 'الشعب التابعة', items: sections }]}/>
              <Button variant="outline" disabled={busy !== '' || targets.length === 0}>{spin('delegate', <Send/>)}{targets.length > 1 ? `إحالة إلى ${targets.length} شعب` : 'إحالة إلى الشعبة'}</Button>
            </form>}
            {reply && <Button variant="outline" disabled={busy !== ''} onClick={() => setSign({ bookId: reply.id, kind: 'signature', title: `توقيع مسؤول ${unit?.name ?? 'القسم'}` })}>{signedByMe(reply.id) ? <Check/> : <PenLine/>}{signedByMe(reply.id) ? 'تم توقيع الكتاب الجديد' : 'توقيع الكتاب الجديد'}</Button>}
            <Button disabled={busy !== '' || !signedByMe(reply?.id)} onClick={() => void run('return', () => supabase.rpc('unit_return', { _book: book.id }), 'أُرسل الكتاب إلى المدير للتوقيع')}>{spin('return', <Send/>)}إرسال إلى المدير للتوقيع</Button>
            {!signedByMe(reply?.id) && <small>يُفعَّل الإرسال بعد إنشاء الكتاب الجديد وتوقيعه.</small>}
            {mine !== null && <Button variant="ghost" disabled={busy !== ''} aria-label="إعادة توجيه الكتاب المستلم داخلياً" onClick={() => onMemo(book)}><Send/>إعادة توجيه الكتاب داخلياً</Button>}
            {reply && <Button variant="ghost" disabled={busy !== ''} aria-label="إعادة توجيه رد القطاع أو القسم داخلياً" onClick={() => onMemo(reply)}><Reply/>إعادة توجيه الرد داخلياً</Button>}
          </>}
          {earlyAtDirector && <>
            <p>وصل {returned.length === 1 ? 'جواب جهة واحدة' : `جواب ${returned.length} جهات`}. يمكنك الاطلاع والتوقيع الآن؛ يبقى مسار الكتاب مفتوحاً حتى تُكمل بقية الجهات.</p>
            {signRows(returned, true)}
            <Button variant="outline" disabled={busy !== ''} onClick={() => void run('hold', () => supabase.rpc('director_hold', { _book: book.id }), 'سُجّل الاطلاع؛ الكتاب بانتظار بقية الجهات')}>{spin('hold', <Check/>)}تم الاطلاع، بانتظار بقية الجهات</Button>
          </>}
          {act && stage === 'director_sign' && replies.length > 0 && <>
            <p>{many ? `راجع الكتب الجديدة المرفقة (${replies.length}) ووقّع كلاً منها، ثم أحلها إلى الإدارية (الصادر).` : 'راجع الكتاب الجديد المرفق ووقّعه، ثم أحله إلى الإدارية (الصادر).'}</p>
            {signRows(replies, many)}
            <Button disabled={busy !== '' || !allSigned} onClick={() => void run('approve', () => supabase.rpc('director_approve', { _book: book.id }), 'أُحيل الكتاب إلى الإدارية (الصادر)')}>{spin('approve', <Send/>)}إحالة إلى الإدارية (الصادر)</Button>
            {!allSigned && <small>{many ? 'وقّع كل الكتب الجديدة أولاً لتفعيل الإحالة.' : 'وقّع الكتاب الجديد أولاً لتفعيل الإحالة.'}</small>}
          </>}
          {act && stage === 'registry_out' && replies.length > 0 && <>
            <p>{many ? `أضف رقم وتاريخ الصادر؛ تأخذ الكتب المرفقة (${replies.length}) أرقاماً متسلسلة تبدأ من هذا الرقم، ثم يؤرشف الوارد والصادر معاً.` : 'أضف رقم وتاريخ الصادر ثم أرشف الوارد والصادر معاً.'}</p>
            {replies.map(r => <Button key={r.id} variant="outline" disabled={busy !== '' || stamped(r.id)} onClick={() => void stamp(r.id, 'الإدارية • الصادر')}>{spin('stamp', <Stamp/>)}{stamped(r.id) ? 'خُتم الكتاب' : 'ختم الصادر'}{many ? ` • ${value(r, 'source')}` : ''}</Button>)}
            <form className="mail-form" key={serial.data ?? 'out'} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run('issue', () => supabase.rpc('issue_outgoing', { _book: book.id, _out_number: String(f.get('out_number')), _out_date: String(f.get('out_date')) }), 'صدر الكتاب وأُرشف الوارد والصادر'); }}>
              <label className="field">رقم الصادر<input name="out_number" dir="ltr" maxLength={30} defaultValue={serial.data ?? ''} placeholder="تلقائي"/></label>
              <label className="field">تاريخ الصادر<input name="out_date" type="date" defaultValue={today()} required/></label>
              <Button disabled={busy !== ''}>{spin('issue', <Archive/>)}إصدار وأرشفة</Button>
            </form>
          </>}
        </section>
        {stage !== 'registry_in' && (admin || mine === REGISTRY) && <Tabs defaultValue="book" dir="rtl"><TabsList className="grid w-full grid-cols-2"><TabsTrigger value="book">الكتاب</TabsTrigger><TabsTrigger value="external">إرسال خارجي</TabsTrigger></TabsList><TabsContent value="external"><ExternalReferral book={book}/></TabsContent></Tabs>}
        <section className="mail-attachments" aria-label="المرفقات">
          <h3><Paperclip/>المرفقات والأوليات <span className="count-label">{attachments.length}</span></h3>
          {attachments.length === 0 && <p>لا توجد مرفقات.</p>}
          <ul>{attachments.map(a => <li key={a.id}><button onClick={() => void download(a.path)} aria-label={`تنزيل ${a.file_name}`}><Download/><span>{a.file_name}</span><small>{Math.max(1, Math.round(a.size_bytes / 1024))} ك.ب</small></button></li>)}</ul>
          {act && <><input ref={fileInput} type="file" className="sr-only" aria-label="اختيار مرفق" onChange={e => void upload(e.target.files?.[0])}/><Button variant="outline" size="sm" disabled={busy !== ''} onClick={() => fileInput.current?.click()}>{spin('upload', <Upload/>)}إضافة مرفق</Button></>}
        </section>
        <section aria-label="حركة الكتاب"><h3>حركة الكتاب</h3><div className="movement-list">{movements.map(m => <div key={m.id}><Check size={16}/><strong>{m.department}</strong><span>{duration(dwellMinutes(m.entered_at, m.left_at, now))}</span><small>{when(m.entered_at)}{m.left_at ? '' : ' • لدى الجهة الآن'}</small></div>)}</div></section>
      </aside>
    </div>
  </>;
}
