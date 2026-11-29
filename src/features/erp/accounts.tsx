import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Building2, ChevronDown, ChevronLeft, GitBranch, Inbox, KeyRound, Loader2, Plus, Trash2, Truck, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { type ERPData, type RecordRow, type UnitAccount, duration, value } from './model';
import { DIRECTOR, REGISTRY, boxStats, inboxOf } from './mail-rules';
import { createUnit, createUnitAccount, deleteUnit, deleteUnitAccount, resetUnitPassword } from './accounts.functions';

type Unit = { id: string; name: string; type: string; icon: typeof Building2; child: boolean; removable: boolean; parent: boolean; subCount: number };
type Pending =
  | { mode: 'unit'; parentId: string | null; parentName: string }
  | { mode: 'account'; unit: { id: string; name: string } }
  | { mode: 'password' | 'remove-account'; unit: { id: string; name: string }; account: UnitAccount }
  | { mode: 'remove-unit'; unit: { id: string; name: string } };

const titles: Record<Pending['mode'], string> = { unit: 'قسم جديد', account: 'حساب دخول جديد', password: 'تغيير كلمة المرور', 'remove-account': 'حذف الحساب', 'remove-unit': 'حذف القسم' };
const done: Record<Pending['mode'], string> = { unit: 'أُنشئ القسم وحسابه؛ سلّم البريد وكلمة المرور للمسؤول', account: 'أُنشئ الحساب؛ سلّم البريد وكلمة المرور للمسؤول', password: 'تغيّرت كلمة المرور', 'remove-account': 'حُذف الحساب', 'remove-unit': 'حُذف القسم وحساباته' };

/** One set of dialogs for creating and removing departments, sections and their sign-in accounts. */
function useUnitDialogs() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const unit = useServerFn(createUnit); const account = useServerFn(createUnitAccount); const reset = useServerFn(resetUnitPassword); const dropAccount = useServerFn(deleteUnitAccount); const dropUnit = useServerFn(deleteUnit);
  const mutation = useMutation({
    mutationFn: async (input: { name: string; manager: string; email: string; password: string }) => {
      if (!pending) return { ok: false as const, error: '' };
      switch (pending.mode) {
        case 'unit': return unit({ data: { ...input, parentId: pending.parentId } });
        case 'account': return account({ data: { unitId: pending.unit.id === REGISTRY ? null : pending.unit.id, email: input.email, password: input.password } });
        case 'password': return reset({ data: { userId: pending.account.user_id, password: input.password } });
        case 'remove-account': return dropAccount({ data: { userId: pending.account.user_id } });
        case 'remove-unit': return dropUnit({ data: { unitId: pending.unit.id } });
      }
    },
    onSuccess: async result => {
      if (!result.ok) { setError(result.error); return; }
      if (pending) toast.success(done[pending.mode]);
      setPending(null); await queryClient.invalidateQueries({ queryKey: ['municipality-erp'] });
    },
    onError: () => setError('تحقق من الاسم والبريد وأن كلمة المرور ثمانية أحرف على الأقل.'),
  });
  const ask = (next: Pending) => { setError(''); setPending(next); };
  const removing = pending?.mode === 'remove-account' || pending?.mode === 'remove-unit';
  const section = pending?.mode === 'unit' && pending.parentId !== null;
  const dialogs = <Dialog open={Boolean(pending)} onOpenChange={open => { if (!open) setPending(null); }}><DialogContent dir="rtl">
    <DialogTitle className="text-right">{pending ? (section ? 'شعبة جديدة' : titles[pending.mode]) : ''}</DialogTitle>
    <DialogDescription className="text-right">{pending?.mode === 'unit' ? pending.parentName : pending?.unit.name}{pending && 'account' in pending ? ` • ${pending.account.email}` : ''}</DialogDescription>
    {pending && <form className="space-y-4" onSubmit={e => { e.preventDefault(); setError(''); const f = new FormData(e.currentTarget); const text = (k: string) => String(f.get(k) ?? ''); mutation.mutate({ name: text('name'), manager: text('manager'), email: text('email'), password: text('password') }); }}>
      {pending.mode === 'unit' && <><label className="field">{section ? 'اسم الشعبة' : 'اسم القسم'}<input name="name" required minLength={2} maxLength={80} placeholder={section ? 'مثال: شعبة الصيانة' : 'مثال: قسم التجارية'}/></label><label className="field">اسم المسؤول (اختياري)<input name="manager" maxLength={80}/></label></>}
      {(pending.mode === 'unit' || pending.mode === 'account') && <label className="field">البريد الإلكتروني للحساب<input name="email" type="email" dir="ltr" required maxLength={120} autoComplete="off"/></label>}
      {!removing && <label className="field">كلمة المرور (8 أحرف على الأقل)<input name="password" type="text" dir="ltr" required minLength={8} maxLength={72} autoComplete="off"/></label>}
      {pending.mode === 'remove-account' && <p className="text-sm">لن يتمكن هذا الحساب من الدخول بعد الحذف. تبقى الكتب وحركتها محفوظة.</p>}
      {pending.mode === 'remove-unit' && <p className="text-sm">سيُحذف «{pending.unit.name}» مع حسابات دخوله. تبقى الكتب التي مرّت به وحركتها محفوظة.</p>}
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
      <Button className="w-full" variant={removing ? 'destructive' : 'default'} disabled={mutation.isPending}>{mutation.isPending && <Loader2 className="animate-spin"/>}{pending.mode === 'unit' ? (section ? 'إنشاء الشعبة وحسابها' : 'إنشاء القسم وحسابه') : pending.mode === 'account' ? 'إنشاء الحساب' : pending.mode === 'password' ? 'حفظ كلمة المرور' : 'تأكيد الحذف'}</Button>
    </form>}
  </DialogContent></Dialog>;
  return { ask, dialogs };
}

export function AddDepartmentButton({ onDemo }: { onDemo?: () => void }) {
  const { ask, dialogs } = useUnitDialogs();
  return <><Button size="lg" className="add-department-action" onClick={() => onDemo ? onDemo() : ask({ mode: 'unit', parentId: null, parentName: 'قسم داخل المديرية بحساب دخول خاص' })}><Plus/>إضافة قسم</Button>{dialogs}</>;
}

/**
 * Work summary and sign-in accounts of the units. Without `root` it lists the whole directorate for the director;
 * with `root` it lists the sections of one sector or department for its head.
 */
export function UnitsPanel({ data, root, now = Date.now() }: { data: ERPData; root?: RecordRow; now?: number }) {
  const { ask, dialogs } = useUnitDialogs();
  const books = data.records.filter(r => r.kind === 'book');
  const sectors = data.records.filter(r => r.kind === 'sector');
  const departments = data.records.filter(r => r.kind === 'department');
  const sections = (parent: RecordRow): Unit[] => departments.filter(d => d.sector_id === parent.id).map(d => ({ id: d.id, name: d.name, type: `شعبة تابعة إلى ${parent.name}`, icon: GitBranch, child: true, removable: true, parent: false, subCount: 0 }));
  const [opened, setOpened] = useState<string[]>([]);
  const subCount = (parent: RecordRow) => departments.filter(d => d.sector_id === parent.id).length;
  const shown = (parent: RecordRow) => opened.includes(parent.id) ? sections(parent) : [];
  const units: Unit[] = root ? sections(root) : [
    { id: DIRECTOR, name: 'مكتب المدير', type: 'إدارة البلدية', icon: Building2, child: false, removable: false, parent: false, subCount: 0 },
    { id: REGISTRY, name: 'الشؤون الإدارية • الوارد والصادر', type: 'قسم في المديرية', icon: Inbox, child: false, removable: false, parent: false, subCount: 0 },
    ...departments.filter(d => !d.sector_id).flatMap(d => [{ id: d.id, name: d.name, type: 'قسم في المديرية', icon: GitBranch, child: false, removable: true, parent: true, subCount: subCount(d) }, ...shown(d)]),
    ...sectors.flatMap(s => [{ id: s.id, name: s.name, type: 'قطاع', icon: Building2, child: false, removable: false, parent: true, subCount: subCount(s) }, ...shown(s)]),
  ];
  const accountsOf = (unit: Unit) => data.accounts.filter(a => unit.id === REGISTRY ? a.kind === 'registry' : a.unit_id === unit.id);

  return <section className="units-panel">
    <div className="section-heading"><div><h2>{root ? `شعب ${root.name}` : 'خلاصة عمل الأقسام والقطاعات'}</h2><p>{root ? 'أنشئ شعبك وحساب دخول لكل مسؤول شعبة، وتابع إنجازها' : 'نسبة إنجاز كل جهة ووقت معاملاتها وحسابات دخولها؛ ادخل إلى الصفحة لمعرفة موضع التأخير'}</p></div>
      <Button variant="outline" size="sm" onClick={() => ask({ mode: 'unit', parentId: root?.id ?? null, parentName: root ? `شعبة تابعة إلى ${root.name}` : 'قسم داخل المديرية بحساب دخول خاص' })}><Plus/>{root ? 'إضافة شعبة' : 'إضافة قسم في المديرية'}</Button></div>
    {units.length === 0 && <p className="empty-state">لا توجد شعب بعد. أضف شعبة لتنشئ حساب مسؤولها.</p>}
    <ul className="units-list">{units.map(unit => { const accounts = accountsOf(unit); const stats = boxStats(unit.id, books, data.movements, now); return <li key={unit.id} className={unit.child ? 'is-child' : ''}>
      <span className="unit-icon"><unit.icon/></span>
      <div className="unit-name"><strong>{unit.name}</strong><small>{unit.type}</small>{unit.subCount > 0 && <button type="button" className="unit-toggle" aria-expanded={opened.includes(unit.id)} aria-label={`${opened.includes(unit.id) ? 'إخفاء' : 'عرض'} شعب ${unit.name}`} onClick={() => setOpened(opened.includes(unit.id) ? opened.filter(id => id !== unit.id) : [...opened, unit.id])}>{unit.subCount} شعب<ChevronDown/></button>}</div>
      <div className="unit-stats" aria-label={`خلاصة ${unit.name}`}>
        <div className="unit-progress" role="img" aria-label={`نسبة الإنجاز ${stats.percent}%`}><span style={{ width: `${stats.percent}%` }}/></div>
        {stats.received === 0 ? <small>لم تصلها معاملات بعد</small> : <small><b>{stats.percent}%</b> إنجاز • وارد {stats.received} • منجز {stats.done} • معلق {stats.waiting} • متوسط المعاملة {duration(stats.averageMinutes)}</small>}
        {stats.slowest && <small className="unit-delay">أقدم معاملة معلقة منذ {duration(stats.slowest.minutes)}: {stats.slowest.book.name}</small>}
      </div>
      <div className="unit-accounts">{unit.id !== DIRECTOR && accounts.length === 0 && <small>لا يوجد حساب دخول</small>}{accounts.map(account => <span key={account.user_id}><span dir="ltr">{account.email}</span>
        <Button variant="ghost" size="icon" aria-label={`تغيير كلمة مرور ${account.email}`} onClick={() => ask({ mode: 'password', unit, account })}><KeyRound/></Button>
        <Button variant="ghost" size="icon" aria-label={`حذف حساب ${account.email}`} onClick={() => ask({ mode: 'remove-account', unit, account })}><Trash2/></Button></span>)}</div>
      <div className="unit-buttons">
        {unit.id !== DIRECTOR && <Button variant="outline" size="icon" aria-label={`إنشاء حساب ${unit.name}`} title="حساب دخول جديد" onClick={() => ask({ mode: 'account', unit })}><UserPlus/></Button>}
        {!root && unit.parent && <Button variant="outline" size="icon" aria-label={`إضافة شعبة إلى ${unit.name}`} title="إضافة شعبة" onClick={() => ask({ mode: 'unit', parentId: unit.id, parentName: `شعبة تابعة إلى ${unit.name}` })}><Plus/></Button>}
        {unit.removable && <Button variant="outline" size="icon" aria-label={`حذف ${unit.name}`} title="حذف" onClick={() => ask({ mode: 'remove-unit', unit })}><Trash2/></Button>}
        <Button variant="ghost" size="sm" asChild><Link to="/unit/$unitId" params={{ unitId: unit.id }} aria-label={`دخول صفحة ${unit.name}`}>دخول<ChevronLeft/></Link></Button>
      </div>
    </li>; })}</ul>
    {dialogs}
  </section>;
}

/** Sidebar list: every directorate department and sector opens on its own page; the director adds and removes departments here. */
export function SidebarUnits({ data, canManage, onDemo, section, onSection, adminTab, onAdminTab, folderCounts }: { data: ERPData; canManage: boolean; onDemo?: () => void; section?: string; onSection?: (section: string) => void; adminTab?: string; onAdminTab?: (tab: string) => void; folderCounts?: {incoming:number;outgoing:number;archive:number} }) {
  const { ask, dialogs } = useUnitDialogs();
  const books = data.records.filter(r => r.kind === 'book');
  const departments = data.records.filter(r => r.kind === 'department' && !r.sector_id && value(r, 'parent') !== REGISTRY);
  const administrative = data.records.filter(r => r.kind === 'department' && value(r, 'parent') === REGISTRY);
  const sectors = data.records.filter(r => r.kind === 'sector');
  const item = (unit: RecordRow, icon: ReactNode, removable: boolean) => { const waiting = inboxOf(unit.id, books, data.movements).length; return <li key={unit.id}>
    {onDemo ? <button className="side-unit-link" onClick={onDemo}>{icon}<span>{unit.name}</span></button> : <Link className="side-unit-link" to="/unit/$unitId" params={{ unitId: unit.id }}>{icon}<span>{unit.name}</span>{waiting > 0 && <b>{waiting}</b>}</Link>}
    {removable && <button className="side-unit-remove" aria-label={`حذف ${unit.name}`} onClick={() => onDemo ? onDemo() : ask({ mode: 'remove-unit', unit })}><Trash2/></button>}
  </li>; };
  return <div className="side-units">
    <p className="nav-caption">أقسام المديرية{(canManage || onDemo) && <button aria-label="إضافة قسم" title="إضافة قسم" onClick={() => onDemo ? onDemo() : ask({ mode: 'unit', parentId: null, parentName: 'قسم داخل المديرية بحساب دخول خاص' })}><Plus/></button>}</p>
    {onSection && <div>
      <Button variant="ghost" className={`nav-item ${section === 'books' ? 'active' : ''}`} aria-expanded={section === 'books'} onClick={() => onSection('books')}><Inbox/><span>الشؤون الإدارية</span><ChevronLeft/></Button>
      {section === 'books' && <nav className="admin-subnav" aria-label="داخل الشؤون الإدارية">
        {([['incoming', 'الوارد'], ['outgoing', 'الصادر'], ['archive', 'الأرشفة']] as const).map(([tab, label]) => <Button key={tab} variant="ghost" className={adminTab === tab ? 'active' : ''} onClick={() => onAdminTab?.(tab)}><span>{label}</span><b>{folderCounts?.[tab] ?? 0}</b></Button>)}
        {administrative.map(unit => onDemo ? <Button variant="ghost" key={unit.id} onClick={onDemo}>{unit.name}</Button> : <Button variant="ghost" key={unit.id} asChild><Link to="/unit/$unitId" params={{ unitId: unit.id }}>{unit.name}</Link></Button>)}
      </nav>}
    </div>}
    <ul>{departments.map(d => item(d, <GitBranch/>, canManage || Boolean(onDemo)))}{onSection && <li><Button variant="ghost" className={`side-unit-link ${section === 'fleet' ? 'active' : ''}`} onClick={() => onSection('fleet')}><Truck/><span>قسم الآليات</span></Button></li>}</ul>
    {departments.length === 0 && <small>لا توجد أقسام بعد</small>}
    <p className="nav-caption">القطاعات</p>
    <ul>{sectors.map(s => item(s, <Building2/>, false))}</ul>
    {dialogs}
  </div>;
}
