import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Check, CheckCheck, ChevronLeft, ChevronRight, Clock3, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { getAlertHistory, markBookAlertRead, saveAlertRule } from './alerts.functions';
import { validateAlertMinutes } from './alert-rules';
import { duration, type AlertRule, type BookAlert, type ERPData } from './model';

export function AlertSettings({ rule }: { rule: AlertRule | undefined }) {
  const [minutes, setMinutes] = useState(rule ? String(rule.threshold_minutes) : '');
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveAlertRule);
  const cache = useQueryClient();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      validateAlertMinutes(Number(minutes));
      setBusy(true);
      await save({ data: { minutes: Number(minutes), enabled } });
      await cache.invalidateQueries({ queryKey: ['municipality-erp'] });
      toast.success('تم حفظ إعدادات تنبيهات الكتب');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'تعذر الحفظ');
    } finally { setBusy(false); }
  }
  return <section className="alert-settings">
    <div className="section-heading"><div><h2><Clock3 size={17} />مدة بقاء الكتب في الأقسام</h2><p>{rule ? `المدة المحفوظة: ${duration(rule.threshold_minutes)} • ${rule.enabled ? 'التنبيه مفعّل' : 'التنبيه متوقف'}` : 'لم تُحدد مدة التنبيه بعد'}</p></div></div>
    <form onSubmit={submit} className="alert-rule-form">
      <label className="field">المدة المسموحة بالدقائق<input aria-label="المدة المسموحة بالدقائق" type="number" min="1" max="2147483647" step="1" required value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
      <label className="alert-switch"><Switch checked={enabled} onCheckedChange={setEnabled} aria-label="تفعيل تنبيهات التأخر" /><span>تنبيهات التأخر</span></label>
      <Button type="submit" disabled={busy}><Save />{busy ? 'جارٍ الحفظ…' : 'حفظ مدة التنبيه'}</Button>
    </form>
  </section>;
}

export function AlertList({ data, compact = false, onOpenBook }: { data: ERPData; compact?: boolean; onOpenBook: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [unread, setUnread] = useState(false);
  const [loaded, setLoaded] = useState<{ alerts: BookAlert[]; total: number } | null>(null);
  const read = useServerFn(markBookAlertRead);
  const history = useServerFn(getAlertHistory);
  const cache = useQueryClient();
  const rows = compact ? data.alerts.slice(0, 3) : loaded?.alerts ?? data.alerts;
  const total = loaded?.total ?? data.alertTotal;
  async function load(nextPage: number, onlyUnread = unread) {
    setBusy(true);
    try {
      const result = await history({ data: { page: nextPage, unread: onlyUnread } });
      setLoaded(result); setPage(nextPage); setUnread(onlyUnread);
    } catch { toast.error('تعذر تحميل التنبيهات'); }
    finally { setBusy(false); }
  }
  async function mark(id: string | null) {
    setBusy(true);
    try {
      await read({ data: { id } });
      await cache.invalidateQueries({ queryKey: ['municipality-erp'] });
      if (loaded) { const result = await history({ data: { page, unread } }); setLoaded(result); }
    } catch { toast.error('تعذر تحديث التنبيه'); }
    finally { setBusy(false); }
  }
  return <section className={compact ? 'alert-list compact' : 'alert-list'}>
    {!compact && <div className="section-heading"><h2><Bell size={17} />سجل التنبيهات <span className="count-label">{data.unreadAlerts} غير مقروء</span></h2><Button variant="outline" size="sm" disabled={busy || !data.unreadAlerts} onClick={() => void mark(null)}><CheckCheck />قراءة الكل</Button></div>}
    {!compact && <div className="alert-filters"><Button size="sm" variant={unread ? 'ghost' : 'secondary'} disabled={busy} onClick={() => void load(0, false)}>الكل</Button><Button size="sm" variant={unread ? 'secondary' : 'ghost'} disabled={busy} onClick={() => void load(0, true)}>غير المقروءة</Button></div>}
    {!rows.length && <div className="empty-state"><BellOff size={23} /><p>لا توجد تنبيهات {unread ? 'غير مقروءة' : 'تأخر'} حالياً</p></div>}
    {rows.map(alert => <article key={alert.id} className={`book-alert ${alert.read_at ? 'is-read' : 'is-unread'}`}>
      <Clock3 className="text-destructive" size={18} />
      <div className="book-alert-content"><Button variant="link" className="alert-book-title" onClick={() => onOpenBook(alert.book_id)}>{alert.book_name}</Button><p><span dir="ltr">{alert.book_number}</span> • {alert.department}</p><p>تجاوز المدة المحددة: {duration(alert.threshold_minutes)}</p><small>وقت التجاوز: {new Date(alert.exceeded_at).toLocaleString('ar-IQ')}</small></div>
      {!alert.read_at ? <Button title="تحديد كمقروء" aria-label={`قراءة تنبيه ${alert.book_name}`} size="icon" variant="ghost" disabled={busy} onClick={() => void mark(alert.id)}><Check /></Button> : <span className="alert-read-state"><CheckCheck size={15} />مقروء</span>}
    </article>)}
    {!compact && total > 20 && <div className="alert-pagination"><Button aria-label="صفحة التنبيهات السابقة" variant="outline" size="icon" disabled={busy || page === 0} onClick={() => void load(page - 1)}><ChevronRight /></Button><span>{page + 1} / {Math.ceil(total / 20)}</span><Button aria-label="صفحة التنبيهات التالية" variant="outline" size="icon" disabled={busy || (page + 1) * 20 >= total} onClick={() => void load(page + 1)}><ChevronLeft /></Button></div>}
  </section>;
}