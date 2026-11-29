import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { RecordRow } from './model';
import { PickUnits, splitUnits } from './paper';
import { ExternalReferral } from './external-referral';

export function RegistryReferral({ book, units, busy, onSend }: { book: RecordRow; units: RecordRow[]; busy: boolean; onSend: (targets: string[]) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [targets, setTargets] = useState<string[]>([]);
  return <section className="space-y-3" aria-label="إحالة الإدارية">
    <Button variant="outline" className="w-full" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}><Send/>إحالة</Button>
    {open && <Tabs defaultValue="internal" dir="rtl"><TabsList className="grid w-full grid-cols-2"><TabsTrigger value="internal">إحالة داخلية</TabsTrigger><TabsTrigger value="external">إرسال خارجي</TabsTrigger></TabsList><TabsContent value="internal"><form className="mail-form" onSubmit={async event => { event.preventDefault(); if (targets.length === 0) return; if (await onSend(targets)) { setTargets([]); setOpen(false); } }}>
      <PickUnits legend="إحالة إلى الأقسام والقطاعات" picked={targets} onChange={setTargets} subs={splitUnits(units).subs} groups={[
        { label: 'الأقسام', items: splitUnits(units).departments },
        { label: 'القطاعات', items: splitUnits(units).sectors },
      ]}/>
      <Button disabled={busy || targets.length === 0}>{busy ? <Loader2 className="animate-spin"/> : <Send/>}إرسال إلى الجهات المحددة{targets.length > 0 ? ` (${targets.length})` : ''}</Button>
    </form></TabsContent><TabsContent value="external"><ExternalReferral book={book}/></TabsContent></Tabs>}
  </section>;
}