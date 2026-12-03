import { z } from 'zod';
export const prioritySchema = z.enum(['Low', 'Normal', 'High']);
export const recurrenceSchema = z.enum(['None', 'Daily', 'Weekly', 'Monthly']);
export const statusSchema = z.enum(['Pending', 'Completed']);
const utc = z.iso.datetime({ offset: true }).refine(v => /(?:Z|\+00:00)$/.test(v));
export const taskSchema = z.object({ id: z.uuid(), householdId: z.uuid(), title: z.string().min(1).max(150), description: z.string().nullable(),
  assignedToUserId: z.uuid().nullable(), createdByUserId: z.uuid(), dueAtUtc: utc.nullable(), status: statusSchema, priority: prioritySchema,
  recurrenceType: recurrenceSchema, recurrenceInterval: z.number().int().min(1).max(366), completedAtUtc: utc.nullable(), completedByUserId: z.uuid().nullable(),
  createdAtUtc: utc, updatedAtUtc: utc, concurrencyToken: z.string().regex(/^[A-Za-z0-9+/]{11}=$/), occurrenceNumber: z.number().int().nonnegative() });
export const historySchema = z.object({ id: z.uuid(), taskId: z.uuid(), completedByUserId: z.uuid(), completedAtUtc: utc,
  occurrenceDueAtUtc: utc.nullable(), occurrenceNumber: z.number().int().nonnegative(), revertedAtUtc: utc.nullable(), revertedByUserId: z.uuid().nullable() });
export const taskPageSchema = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), page: z.number().int().positive(), pageSize: z.number().int().min(1).max(100), totalCount: z.number().int().nonnegative() });
export type HouseholdTask = z.infer<typeof taskSchema>;
export type TaskHistory = z.infer<typeof historySchema>;
export type TaskInput = Pick<HouseholdTask, 'title' | 'description' | 'assignedToUserId' | 'dueAtUtc' | 'priority' | 'recurrenceType' | 'recurrenceInterval'>;
export type TaskFilter = { status?: HouseholdTask['status']; assignedToUserId?: string; dueBeforeUtc?: string };
export type TaskPage<T> = { items: T[]; page: number; pageSize: number; totalCount: number };
