import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { addAccount, addUnit, callerOf, removeAccount, removeUnit, setPassword } from './accounts.server';

const uuid = z.string().regex(/^[0-9a-f-]{36}$/i);
const password = z.string().min(8).max(72);
const email = z.string().trim().toLowerCase().email().max(120);

export const createUnit = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(2).max(80), manager: z.string().trim().max(80), parentId: uuid.nullable(), email, password }).parse(input))
  .handler(async ({ data, context }) => addUnit(await callerOf(context.supabase, context.userId), data));

export const createUnitAccount = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ unitId: uuid.nullable(), email, password }).parse(input))
  .handler(async ({ data, context }) => addAccount(await callerOf(context.supabase, context.userId), data.unitId, data.email, data.password));

export const resetUnitPassword = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: uuid, password }).parse(input))
  .handler(async ({ data, context }) => setPassword(await callerOf(context.supabase, context.userId), data.userId, data.password));

export const deleteUnitAccount = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: uuid }).parse(input))
  .handler(async ({ data, context }) => removeAccount(await callerOf(context.supabase, context.userId), data.userId));

export const deleteUnit = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ unitId: uuid }).parse(input))
  .handler(async ({ data, context }) => removeUnit(await callerOf(context.supabase, context.userId), data.unitId));
