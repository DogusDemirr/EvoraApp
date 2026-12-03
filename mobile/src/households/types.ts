import { z } from 'zod';
const role = z.enum(['Owner', 'Member']);
export const householdSchema = z.object({ id: z.uuid(), name: z.string(), description: z.string().nullable(), createdByUserId: z.uuid(), createdAtUtc: z.string(), updatedAtUtc: z.string(), role, concurrencyToken: z.string() });
export const memberSchema = z.object({ id: z.uuid(), userId: z.uuid(), displayName: z.string(), role, joinedAtUtc: z.string() });
export const invitationSchema = z.object({ id: z.uuid(), token: z.string().regex(/^[A-Za-z0-9_-]{86}$/), expiresAtUtc: z.string(), maxUses: z.number().int() });
export type Household = z.infer<typeof householdSchema>;
export type Member = z.infer<typeof memberSchema>;
export type Invitation = z.infer<typeof invitationSchema>;
