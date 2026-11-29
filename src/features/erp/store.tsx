import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDownToLine, ArrowUpFromLine, Loader2, PackagePlus, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import type { RecordRow } from './model';
import { type StoreItem, balanceAfter, ledger, storeTotals } from './store-rules';

const readable = (message: string) => /[\u0600-\u06FF]/.test(message) ? message : 'تعذر تنفيذ العملية. تحقق من الصلاحية وحاول مرة أخرى.';
const extraOf = (item: StoreItem, label: string) => item.extra && typeof item.extra === 'object' && !Array.isArray(item.extra) ? String(item.extra[label] ?? '') : '';
const when = (iso: string) => new Date(iso).toLocaleString('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' });

type Form = { mode: 'item' } | { mode: 'in' | 'out'; item: StoreItem } | { mode: 'fields' };

/** Stores department: materials, the entry and withdrawal form, and a live stocktake. */
export function StorePanel({ unit, canEdit, admin }: { unit: RecordRow; canEdit: boolean; admin: boolean }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState('');
  const key = ['municipal-store', unit.id];
  const store = useQuery({ queryKey: key, refetchInterval: 30000, queryFn: async () => {
    const [items, fields] = await Promise.all([supabase.from('store_items').select('*').eq('unit_id', unit.id).order('serial'), supabase.from('store_fields').select('*').order('created_at')]);
    if (items.error || fields.error) throw new Error('store');
    const ids = (items.data ?? []).map(i => i.id);
    const movements = ids.length ? await supabase.from('store_movements').select('*').in('item_id', ids).order('created_at', { ascending: false }).limit(1000) : { data: [], error: null };
    if (movements.error) throw new Error('store');
    return { items: items.data ?? [], fields: fields.data ?? [], movements: movements.data ?? [] };
  } });
  const serial = useQuery({ queryKey: ['municipal-store-serial', unit.id], enabled: form?.mode === 'item', staleTime: 0, gcTime: 0, queryFn: async () => (await supabase.rpc('store_next_serial', { _unit: unit.id })).data ?? '' });
  const items = store.data?.items ?? []; const fields = store.data?.fields ?? []; const movements = store.data?.movements ?? [];
  const totals = storeTotals(items, movements);
  const log = ledger(movements).slice(0, 30);
  const open = (next: Form) => { setQuantity(''); setForm(next); };
  async function finish(error: { message: string } | null, message: string) {
    setBusy(false);
    if (error) { toast.error(readable(error.message)); return; }
    toast.success(message); setForm(null); await queryClient.invalidateQueries({ queryKey: key });
  }
  const moving = form && (form.mode === 'in' || form.mode === 'out') ? form : null;
  const next = moving ? balanceAfter(moving.item.quantity, moving.mode, Number(quantity)) : null;

  return <section className="store-panel" aria-label="المخازن">
    <div className="section-heading"><div><h2>المخازن • المواد الداخلة والخارجة</h2><p>جرد آني: رصيد كل مادة يتغير فوراً مع كل نموذج إدخال أو سحب</p></div>
      <div className="store-buttons">{admin && <Button variant="outline" size="sm" onClick={() => open({ mode: 'fields' })}><Plus/>حقول الاستمارة</Button>}{canEdit && <Button size="sm" onClick={() => open({ mode: 'item' })}><PackagePlus/>إضافة مادة</Button>}</div></div>
    <div className="store-totals"><div><span>عدد المواد</span><strong>{totals.items}</strong></div><div><span>الرصيد الحالي</span><strong>{totals.stock}</strong></div><div><span>إجمالي الوارد</span><strong>{totals.entered}</strong></div><div><span>إجمالي الصادر</span><strong>{totals.withdrawn}</strong></div></div>
    {store.isError && <p className="empty-state">تعذر تحميل المخزن.</p>}
    <div className="table-scroll"><table><thead><tr><th>الرقم التسلسلي</th><th>اسم المادة</th><th>العدد</th><th>مكان الخزن</th>{fields.map(f => <th key={f.id}>{f.label}</th>)}{canEdit && <th>حركة المادة</th>}</tr></thead>
      <tbody>{items.map(item => <tr key={item.id}><td dir="ltr">{item.serial}</td><td>{item.name}</td><td><strong className={item.quantity === 0 ? 'text-destructive' : ''}>{item.quantity}</strong></td><td>{item.location}</td>{fields.map(f => <td key={f.id}>{extraOf(item, f.label)}</td>)}
        {canEdit && <td><div className="store-row-buttons"><Button variant="outline" size="sm" aria-label={`إدخال ${item.name}`} onClick={() => open({ mode: 'in', item })}><ArrowDownToLine/>إدخال</Button><Button variant="outline" size="sm" aria-label={`سحب ${item.name}`} disabled={item.quantity === 0} onClick={() => open({ mode: 'out', item })}><ArrowUpFromLine/>سحب</Button></div></td>}</tr>)}</tbody></table>
      {!items.length && !store.isLoading && <p className="empty-state">لا توجد مواد في المخزن بعد.</p>}</div>
    <h3 className="store-subtitle">سجل الحركة والجرد</h3>
    <div className="table-scroll"><table><thead><tr><th>الوقت</th><th>المادة</th><th>الحركة</th><th>العدد</th><th>الرصيد بعدها</th><th>الجهة</th><th>التفاصيل</th></tr></thead>
      <tbody>{log.map(m => { const item = items.find(i => i.id === m.item_id); return <tr key={m.id}><td>{when(m.created_at)}</td><td>{item?.name}</td><td><span className={`store-direction ${m.direction}`}>{m.direction === 'in' ? 'وارد' : 'صادر'}</span></td><td>{m.direction === 'in' ? '+' : '−'}{m.quantity}</td><td>{m.balance}</td><td>{m.party}</td><td>{m.note}</td></tr>; })}</tbody></table>
      {!log.length && <p className="empty-state">لا توجد حركات بعد.</p>}</div>

    <Dialog open={Boolean(form)} onOpenChange={o => { if (!o) setForm(null); }}><DialogContent dir="rtl" className="max-h-[90vh] overflow-auto">
      {form?.mode === 'item' && <><DialogTitle className="text-right">استمارة مادة جديدة</DialogTitle><DialogDescription className="text-right">تُسجَّل الكمية الأولى كحركة وارد.</DialogDescription>
        <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); const text = (k: string) => String(f.get(k) ?? '');
          const extra: Record<string, string> = {}; for (const field of fields) { const v = text(`extra-${field.id}`).trim(); if (v) extra[field.label] = v; }
          const { error } = await supabase.rpc('store_add_item', { _unit: unit.id, _name: text('name'), _serial: text('serial'), _location: text('location'), _quantity: Number(text('quantity')), _party: text('party'), _extra: extra });
          await finish(error, 'أضيفت المادة إلى المخزن'); }}>
          <label className="field">اسم المادة<input name="name" required maxLength={120}/></label>
          <div className="grid grid-cols-2 gap-4">
            <label className="field">العدد<input name="quantity" type="number" min={0} step="any" required defaultValue={1} dir="ltr"/></label>
            <label className="field">الرقم التسلسلي للمادة<input key={serial.data ?? ''} name="serial" dir="ltr" maxLength={30} defaultValue={serial.data ?? ''} placeholder="تلقائي"/></label>
            <label className="field">مكان الخزن<input name="location" maxLength={80} placeholder="مثال: مخزن 1 • رف أ"/></label>
            <label className="field">الجهة المورِّدة (اختياري)<input name="party" maxLength={80}/></label>
            {fields.map(field => <label className="field" key={field.id}>{field.label}<input name={`extra-${field.id}`} maxLength={120}/></label>)}
          </div>
          <Button className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin"/> : <Save/>}حفظ المادة</Button>
        </form></>}
      {moving && <><DialogTitle className="text-right">{moving.mode === 'in' ? 'نموذج إدخال مادة' : 'نموذج سحب مادة'}</DialogTitle><DialogDescription className="text-right">{moving.item.name} • الرقم التسلسلي <span dir="ltr">{moving.item.serial}</span> • الرصيد الحالي {moving.item.quantity}</DialogDescription>
        <form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (next === null) return; setBusy(true); const f = new FormData(e.currentTarget);
          const { error } = await supabase.rpc('store_move', { _item: moving.item.id, _direction: moving.mode, _quantity: Number(quantity), _party: String(f.get('party') ?? ''), _note: String(f.get('note') ?? '') });
          await finish(error, moving.mode === 'in' ? 'أُدخلت الكمية وتحدّث الرصيد' : 'سُحبت الكمية وتحدّث الرصيد'); }}>
          <label className="field">العدد<input name="quantity" type="number" min={0} step="any" required dir="ltr" value={quantity} onChange={e => setQuantity(e.target.value)}/></label>
          <label className="field">{moving.mode === 'in' ? 'الجهة المورِّدة' : 'الجهة المستلمة'}<input name="party" maxLength={80} required/></label>
          <label className="field">التفاصيل<input name="note" maxLength={200}/></label>
          <p className="store-preview" role="status">{quantity === '' ? 'أدخل العدد ليظهر الرصيد بعد الحركة.' : next === null ? (moving.mode === 'out' ? `لا يمكن سحب أكثر من الرصيد المتوفر (${moving.item.quantity}).` : 'العدد غير صالح.') : `الرصيد بعد ${moving.mode === 'in' ? 'الإدخال' : 'السحب'}: ${next}`}</p>
          <Button className="w-full" disabled={busy || next === null}>{busy ? <Loader2 className="animate-spin"/> : moving.mode === 'in' ? <ArrowDownToLine/> : <ArrowUpFromLine/>}{moving.mode === 'in' ? 'تأكيد الإدخال' : 'تأكيد السحب'}</Button>
        </form></>}
      {form?.mode === 'fields' && <><DialogTitle className="text-right">حقول استمارة المادة</DialogTitle><DialogDescription className="text-right">الحقول الأساسية ثابتة: اسم المادة، العدد، مكان الخزن، الرقم التسلسلي. أضف حقولاً أخرى لتظهر لمسؤول المخازن.</DialogDescription>
        <ul className="store-fields">{fields.map(field => <li key={field.id}><span>{field.label}</span><Button variant="ghost" size="icon" aria-label={`حذف حقل ${field.label}`} disabled={busy} onClick={async () => { setBusy(true); const { error } = await supabase.from('store_fields').delete().eq('id', field.id); setBusy(false); if (error) { toast.error('تعذر حذف الحقل'); return; } await queryClient.invalidateQueries({ queryKey: key }); }}><Trash2/></Button></li>)}{!fields.length && <li><span className="text-muted-foreground">لا توجد حقول إضافية.</span></li>}</ul>
        <form className="route-form" onSubmit={async e => { e.preventDefault(); const element = e.currentTarget; const label = String(new FormData(element).get('label') ?? '').trim(); if (!label) return; setBusy(true); const { error } = await supabase.from('store_fields').insert({ label }); setBusy(false); if (error) { toast.error('تعذر إضافة الحقل؛ قد يكون موجوداً.'); return; } element.reset(); toast.success('أضيف الحقل إلى الاستمارة'); await queryClient.invalidateQueries({ queryKey: key }); }}>
          <label className="field">اسم الحقل الجديد<input name="label" required maxLength={40} placeholder="مثال: وحدة القياس"/></label><Button disabled={busy}><Plus/>إضافة الحقل</Button>
        </form></>}
    </DialogContent></Dialog>
  </section>;
}
