import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, Save, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { Paper, PickUnits, readable, today } from './paper';
import type { RecordRow } from './model';
import { externalRecipients, externalSignatures, externalSnapshot } from './external-rules';

/** Directory selection is independent of the external delivery channel. */
export function ExternalReferral({ book }: { book: RecordRow }) {
  const [search, setSearch] = useState('');
  const [targets, setTargets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const printable = useRef<HTMLDivElement>(null);
  const dispatches = useQuery({ queryKey: ['external-dispatches', book.id], queryFn: async () => {
    const { data, error } = await supabase.from('external_dispatches').select('*').eq('book_id', book.id).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return data;
  } });
  const dispatch = dispatches.data?.find(row => row.id === selected);
  const snapshot = externalSnapshot.safeParse(dispatch?.book_snapshot);
  const signatures = externalSignatures.safeParse(dispatch?.signatures_snapshot);
  const recipients = externalRecipients.safeParse(dispatch?.recipients);
  async function download() {
    if (!printable.current || !dispatch) return;
    setBusy(true);
    try {
      await document.fonts.ready;
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);
      const canvas = await html2canvas(printable.current, { scale: 2, useCORS: true, backgroundColor: null });
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const width = 190; const height = canvas.height * width / canvas.width; const pageHeight = 277;
      for (let offset = 0; offset < height; offset += pageHeight) {
        if (offset > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, 10 - offset, width, height);
      }
      pdf.save(`صادر-${dispatch.out_number.replaceAll('/', '-')}.pdf`);
    } catch { toast.error('تعذر تنزيل النسخة، حاول مرة أخرى.'); }
    finally { setBusy(false); }
  }
  const agencies = useQuery({ queryKey: ['external-agencies'], queryFn: async () => {
    const { data, error } = await supabase.from('external_agencies').select('id,name,category,official_name').order('category').order('name').limit(500);
    if (error) throw error;
    return data;
  } });
  const rows = (agencies.data ?? []).filter(agency => (agency.name + agency.official_name).includes(search));
  const groups = [...new Set(rows.map(agency => agency.category))].map(category => ({ label: category, items: rows.filter(agency => agency.category === category).map((agency): RecordRow => ({ id: agency.id, name: agency.name, kind: 'external_agency', payload: {}, sector_id: null, created_at: '' })) }));
  return <div className="space-y-3">
    <label className="field"><span className="flex items-center gap-2"><Search size={15}/>جهات محافظة نينوى</span><input aria-label="البحث عن دائرة خارجية" value={search} onChange={event => setSearch(event.target.value)}/></label>
    {agencies.isPending ? <p className="text-muted-foreground text-sm">جارٍ تحميل الدوائر…</p> : agencies.isError ? <p role="alert" className="text-destructive text-sm">تعذر تحميل الدوائر.</p> : <PickUnits legend="الجهات الخارجية" groups={groups} picked={targets} onChange={setTargets}/>}
    <form className="mail-form" onSubmit={async event => {
      event.preventDefault(); setBusy(true); const fields = new FormData(event.currentTarget);
      const { data, error } = await supabase.rpc('external_dispatch_save', { _book: book.id, _agencies: targets, _number: String(fields.get('number') ?? ''), _date: String(fields.get('date') ?? '') });
      setBusy(false);
      if (error || !data) { toast.error(readable(error?.message ?? '')); return; }
      await dispatches.refetch(); setSelected(data); toast.success('سُجّل الصادر الخارجي؛ النسخة جاهزة للتنزيل والتسليم');
    }}>
      <label className="field">رقم الصادر الخارجي<input name="number" required maxLength={30} dir="ltr"/></label>
      <label className="field">تاريخ الصادر الخارجي<input name="date" required type="date" defaultValue={today()}/></label>
      <Button disabled={busy || targets.length === 0}>{busy ? <Loader2 className="animate-spin"/> : <Save/>}تسجيل الصادر الخارجي</Button>
    </form>
    {dispatches.isError && <p role="alert" className="text-destructive text-sm">تعذر تحميل سجل الصادر.</p>}
    {(dispatches.data?.length ?? 0) > 0 && <label className="field">سجل الصادر الخارجي<select aria-label="سجل الصادر الخارجي" value={selected ?? ''} onChange={event => setSelected(event.target.value || null)}><option value="">اختر الصادر</option>{dispatches.data?.map(row => <option key={row.id} value={row.id}>{row.out_number} • {row.out_date}</option>)}</select></label>}
    {dispatch && snapshot.success && signatures.success && recipients.success && <>
      <Button variant="outline" disabled={busy} className="w-full" onClick={() => void download()}><Download/>تنزيل نسخة للتسليم</Button>
      <div ref={printable} dir="rtl" className="external-print-preview">
        <div className="external-print-heading"><strong>صادر خارجي • بلدية الموصل</strong><span>العدد: {dispatch.out_number} • التاريخ: {dispatch.out_date}</span><span>إلى: {recipients.data.map(row => row.official_name || row.name).join('، ')}</span></div>
        <Paper book={snapshot.data} signatures={signatures.data} reply={Boolean(snapshot.data.payload['from_box'] || snapshot.data.payload['parent_id'])}/>
      </div>
    </>}
  </div>;
}