import { z } from 'zod';
import { taskCopy as c } from './copy';
import { prioritySchema, recurrenceSchema, type HouseholdTask, type TaskInput } from './types';
import { localFields, resolveTaskDue } from './dates';
const controlCharacter = (char: string) => char.charCodeAt(0) < 32 || char.charCodeAt(0) >= 127 && char.charCodeAt(0) <= 159;
const taskFormFields = z.object({
  title: z.string().refine(v => v.trim().length >= 1 && v.trim().length <= 150 && !Array.from(v).some(controlCharacter), c.titleError),
  description: z.string().max(2000, c.descriptionError).refine(v => !Array.from(v).some(char => controlCharacter(char) && !['\r', '\n', '\t'].includes(char)), c.descriptionError),
  assignedToUserId: z.union([z.literal(''), z.uuid()]), date: z.string(), time: z.string(), priority: prioritySchema, recurrenceType: recurrenceSchema,
  recurrenceInterval: z.string().regex(/^\d{1,3}$/, c.intervalError).refine(v => Number(v) >= 1 && Number(v) <= 366, c.intervalError),
});
export const taskFormSchemaFor = (original?: HouseholdTask, knownFields = localFields(original?.dueAtUtc ?? null)) => taskFormFields.superRefine((v, ctx) => {
  const due = resolveTaskDue(v, original?.dueAtUtc, knownFields);
  if (due === undefined) ctx.addIssue({ code: 'custom', path: ['date'], message: c.dateError });
  if (v.recurrenceType !== 'None' && due === null) ctx.addIssue({ code: 'custom', path: ['date'], message: c.dueRequired });
  if (v.recurrenceType === 'None' && v.recurrenceInterval !== '1') ctx.addIssue({ code: 'custom', path: ['recurrenceInterval'], message: c.intervalError });
});
export const taskFormSchema = taskFormSchemaFor();
export type TaskFormValues = z.infer<typeof taskFormSchema>;
export const initialValues = (t?: HouseholdTask): TaskFormValues => ({ title: t?.title ?? '', description: t?.description ?? '', assignedToUserId: t?.assignedToUserId ?? '',
  ...localFields(t?.dueAtUtc ?? null), priority: t?.priority ?? 'Normal', recurrenceType: t?.recurrenceType ?? 'None', recurrenceInterval: String(t?.recurrenceInterval ?? 1) });
export function taskInput(v: TaskFormValues, original?: HouseholdTask, knownFields = localFields(original?.dueAtUtc ?? null)): TaskInput {
  const dueAtUtc = resolveTaskDue(v, original?.dueAtUtc, knownFields);
  if (dueAtUtc === undefined) throw new Error(c.dateError);
  return { title: v.title.trim(), description: v.description.trim() || null, assignedToUserId: v.assignedToUserId || null, dueAtUtc,
    priority: v.priority, recurrenceType: v.recurrenceType, recurrenceInterval: Number(v.recurrenceInterval) };
}
