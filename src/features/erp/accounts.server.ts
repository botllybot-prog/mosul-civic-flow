import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { supabaseAdmin } from '@/integrations/supabase/client.server';

export type Result = { ok: true } | { ok: false; error: string };
export type Caller = { admin: boolean; topUnit: string | null };
type UnitRow = { id: string; kind: string; name: string; sector_id: string | null };
const forbidden: Result = { ok: false, error: 'هذا الإجراء من صلاحية المدير أو مسؤول القسم أو القطاع التابع له.' };

/** Who is asking: read through the caller's own session so the database decides the role. */
export async function callerOf(supabase: SupabaseClient<Database>, userId: string): Promise<Caller> {
  const [role, unit] = await Promise.all([supabase.rpc('has_role', { _user_id: userId, _role: 'admin' }), supabase.rpc('my_top_unit')]);
  return { admin: role.data === true, topUnit: unit.data ?? null };
}

function reason(message: string) {
  if (/already|registered|exists/i.test(message)) return 'هذا البريد مستخدم لحساب آخر.';
  if (/weak|pwned|password/i.test(message)) return 'كلمة المرور ضعيفة أو معروفة؛ اختر كلمة أقوى.';
  if (/email/i.test(message)) return 'البريد الإلكتروني غير صالح.';
  return 'تعذر تنفيذ العملية، حاول مرة أخرى.';
}

async function unitRow(id: string): Promise<UnitRow | null> {
  const { data } = await supabaseAdmin.from('erp_records').select('id,kind,name,sector_id').eq('id', id).in('kind', ['sector', 'department']).maybeSingle();
  return data;
}
/** The director manages every unit; a sector or department head manages only the sections under it. */
const manages = (caller: Caller, unit: UnitRow) => caller.admin || (unit.kind === 'department' && unit.sector_id !== null && unit.sector_id === caller.topUnit);

async function insertAccount(unit: UnitRow | null, email: string, password: string): Promise<Result> {
  const created = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) return { ok: false, error: reason(created.error?.message ?? '') };
  const userId = created.data.user.id;
  const sector = unit?.kind === 'sector' ? unit.id : null;
  const role = await supabaseAdmin.from('user_roles').insert({ user_id: userId, role: sector ? 'sector_manager' : 'employee', sector_id: sector });
  const account = role.error ? role : await supabaseAdmin.from('unit_accounts').insert({ user_id: userId, kind: unit ? 'unit' : 'registry', unit_id: unit?.id ?? null, email });
  if (account.error) { await supabaseAdmin.auth.admin.deleteUser(userId); return { ok: false, error: 'تعذر ربط الحساب بالقسم.' }; }
  return { ok: true };
}

export async function addAccount(caller: Caller, unitId: string | null, email: string, password: string): Promise<Result> {
  if (unitId === null) return caller.admin ? insertAccount(null, email, password) : forbidden;
  const unit = await unitRow(unitId);
  if (!unit) return { ok: false, error: 'القسم أو القطاع غير موجود.' };
  return manages(caller, unit) ? insertAccount(unit, email, password) : forbidden;
}

export async function addUnit(caller: Caller, input: { name: string; manager: string; parentId: string | null; email: string; password: string }): Promise<Result> {
  if (input.parentId === null) { if (!caller.admin) return forbidden; }
  else {
    const parent = await unitRow(input.parentId);
    if (!parent || (parent.kind === 'department' && parent.sector_id !== null)) return { ok: false, error: 'القسم أو القطاع غير موجود.' };
    if (!caller.admin && parent.id !== caller.topUnit) return forbidden;
  }
  const same = await supabaseAdmin.from('erp_records').select('id').in('kind', ['sector', 'department']).eq('name', input.name).limit(1);
  if (same.data?.length) return { ok: false, error: 'يوجد قسم أو قطاع بهذا الاسم.' };
  const created = await supabaseAdmin.from('erp_records').insert({ kind: 'department', name: input.name, sector_id: input.parentId, payload: { type: input.parentId ? 'شعبة' : 'قسم', manager: input.manager } }).select('id,kind,name,sector_id').single();
  if (created.error || !created.data) return { ok: false, error: 'تعذر إنشاء القسم.' };
  const account = await insertAccount(created.data, input.email, input.password);
  if (!account.ok) await supabaseAdmin.from('erp_records').delete().eq('id', created.data.id);
  return account;
}

async function accountUnit(caller: Caller, userId: string): Promise<Result> {
  const { data: account } = await supabaseAdmin.from('unit_accounts').select('user_id,kind,unit_id').eq('user_id', userId).maybeSingle();
  if (!account) return { ok: false, error: 'الحساب غير موجود.' };
  if (account.kind === 'registry' || !account.unit_id) return caller.admin ? { ok: true } : forbidden;
  const unit = await unitRow(account.unit_id);
  return unit && manages(caller, unit) ? { ok: true } : forbidden;
}

export async function setPassword(caller: Caller, userId: string, password: string): Promise<Result> {
  const allowed = await accountUnit(caller, userId);
  if (!allowed.ok) return allowed;
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password });
  return error ? { ok: false, error: reason(error.message) } : { ok: true };
}

export async function removeAccount(caller: Caller, userId: string): Promise<Result> {
  const allowed = await accountUnit(caller, userId);
  if (!allowed.ok) return allowed;
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) return { ok: false, error: 'تعذر حذف الحساب.' };
  await supabaseAdmin.from('unit_accounts').delete().eq('user_id', userId);
  return { ok: true };
}

export async function removeUnit(caller: Caller, unitId: string): Promise<Result> {
  const unit = await unitRow(unitId);
  if (!unit || unit.kind !== 'department') return { ok: false, error: 'القسم غير موجود.' };
  if (!manages(caller, unit)) return forbidden;
  const [children, waiting, accounts] = await Promise.all([
    supabaseAdmin.from('erp_records').select('id', { count: 'exact', head: true }).eq('kind', 'department').eq('sector_id', unitId),
    supabaseAdmin.from('erp_records').select('id', { count: 'exact', head: true }).eq('kind', 'book').eq('payload->>stage', 'unit').eq('payload->>unit_id', unitId),
    supabaseAdmin.from('unit_accounts').select('user_id').eq('unit_id', unitId),
  ]);
  if (children.count) return { ok: false, error: 'احذف الشعب التابعة لهذا القسم أولاً.' };
  if (waiting.count) return { ok: false, error: 'لدى القسم كتب بانتظار الإجراء؛ أكملها أو أحلها قبل الحذف.' };
  for (const account of accounts.data ?? []) await supabaseAdmin.auth.admin.deleteUser(account.user_id);
  const { error } = await supabaseAdmin.from('erp_records').delete().eq('id', unitId);
  return error ? { ok: false, error: 'تعذر حذف القسم.' } : { ok: true };
}
