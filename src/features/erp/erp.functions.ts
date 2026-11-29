import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const getERP = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
 const [records,movements,signatures,locations,roles,alerts,alertRules,unread,attachments,accounts] = await Promise.all([
 context.supabase.from('erp_records').select('*').order('created_at'),context.supabase.from('book_movements').select('*').order('entered_at'),context.supabase.from('book_signatures').select('*').order('created_at'),context.supabase.from('gps_locations').select('*'),context.supabase.from('user_roles').select('*'),
 context.supabase.from('book_alerts').select('*',{count:'exact'}).order('created_at',{ascending:false}).order('id').limit(20),
 context.supabase.from('book_alert_rules').select('*').eq('user_id',context.userId),
 context.supabase.from('book_alerts').select('id',{count:'exact',head:true}).is('read_at',null),
 context.supabase.from('book_attachments').select('*').order('created_at'),
 context.supabase.from('unit_accounts').select('*').order('created_at')]);
 for(const result of [records,movements,signatures,locations,roles,alerts,alertRules,unread,attachments,accounts]) if(result.error) throw new Error(result.error.message);
 return {records:records.data ?? [],movements:movements.data ?? [],signatures:signatures.data ?? [],locations:locations.data ?? [],roles:roles.data ?? [],alerts:alerts.data ?? [],alertRules:alertRules.data ?? [],unreadAlerts:unread.count ?? 0,alertTotal:alerts.count ?? 0,attachments:attachments.data ?? [],accounts:accounts.data ?? [],account:(accounts.data ?? []).find(a=>a.user_id===context.userId) ?? null,userId:context.userId};
});
