import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { validateAlertMinutes } from './alert-rules';

export const getAlertHistory = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { page: number; unread: boolean }) => {
    if (!Number.isInteger(input.page) || input.page < 0 || typeof input.unread !== 'boolean') throw new Error('طلب غير صالح');
    return input;
  })
  .handler(async ({ data, context }) => {
    let query = context.supabase.from('book_alerts').select('*', { count: 'exact' })
      .order('created_at', { ascending: false }).order('id')
      .range(data.page * 20, data.page * 20 + 19);
    if (data.unread) query = query.is('read_at', null);
    const result = await query;
    if (result.error) throw new Error('تعذر تحميل التنبيهات.');
    return { alerts: result.data ?? [], total: result.count ?? 0 };
  });

export const saveAlertRule = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { minutes: number; enabled: boolean }) => {
    validateAlertMinutes(input.minutes);
    if (typeof input.enabled !== 'boolean') throw new Error('إعداد غير صالح');
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from('book_alert_rules').upsert({
      user_id: context.userId,
      threshold_minutes: data.minutes,
      enabled: data.enabled,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error('تعذر حفظ مدة التنبيه؛ هذا الإجراء متاح للمدير فقط.');
    return { success: true };
  });

export const markBookAlertRead = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string | null }) => {
    if (input.id !== null && !/^[0-9a-f-]{36}$/i.test(input.id)) throw new Error('تنبيه غير صالح');
    return input;
  })
  .handler(async ({ data, context }) => {
    let query = context.supabase.from('book_alerts').update({ read_at: new Date().toISOString() })
      .eq('user_id', context.userId).is('read_at', null);
    if (data.id) query = query.eq('id', data.id);
    const { error } = await query;
    if (error) throw new Error('تعذر تحديث حالة التنبيه.');
    return { success: true };
  });