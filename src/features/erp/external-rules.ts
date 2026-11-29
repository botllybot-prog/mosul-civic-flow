import { z } from 'zod';
import { DIRECTOR, REGISTRY } from './mail-rules';

export const externalSnapshot = z.object({ id: z.string(), kind: z.string(), name: z.string(), sector_id: z.string().nullable(), created_at: z.string(), payload: z.record(z.string(), z.any()) });
export const externalSignatures = z.array(z.object({ id: z.string(), book_id: z.string(), user_id: z.string(), signer_name: z.string(), image: z.string(), kind: z.string(), created_at: z.string() }));
export const externalRecipients = z.array(z.object({ id: z.string(), name: z.string(), official_name: z.string() }));
export function canExternalDispatch(mine: string | null, admin: boolean) { return admin || mine === REGISTRY || mine === DIRECTOR; }