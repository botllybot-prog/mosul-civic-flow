import { useId, useState } from 'react';
import { Check, Eraser, Keyboard, Loader2, PenLine } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { SignatureCanvas } from './signature';
import { typedMarginImage } from './margin-image';

export function MarginEditor({ onSave }: { onSave: (image: string) => void }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const textId = useId();
  return <Tabs defaultValue="hand" dir="rtl" className="mt-4">
    <TabsList className="grid w-full grid-cols-2" aria-label="طريقة كتابة الهامش">
      <TabsTrigger value="hand" className="gap-2"><PenLine size={16}/>بخط اليد</TabsTrigger>
      <TabsTrigger value="typed" className="gap-2"><Keyboard size={16}/>طباعة</TabsTrigger>
    </TabsList>
    <TabsContent value="hand"><SignatureCanvas tall ink="--blue" label="مساحة كتابة الهامش" saveLabel="إضافة الهامش" onSave={onSave}/></TabsContent>
    <TabsContent value="typed">
      <form className="space-y-4" onSubmit={async event => {
        event.preventDefault();
        if (!text.trim() || saving) return;
        setSaving(true);
        try { onSave(await typedMarginImage(text)); }
        catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر حفظ الهامش.'); }
        finally { setSaving(false); }
      }}>
        <div className="field"><label htmlFor={textId}>نص الهامش</label><Textarea id={textId} dir="rtl" rows={7} value={text} onChange={event => setText(event.target.value)} disabled={saving}/></div>
        <div className="flex justify-between gap-3">
          <Button type="button" variant="outline" disabled={saving || !text} onClick={() => setText('')}><Eraser/>مسح</Button>
          <Button type="submit" disabled={saving || !text.trim()}>{saving ? <Loader2 className="animate-spin"/> : <Check/>}إضافة الهامش</Button>
        </div>
      </form>
    </TabsContent>
  </Tabs>;
}