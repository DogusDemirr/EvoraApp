import { z } from 'zod';
import { copy as c } from '../i18n';
export const taskFormSchema = z.object({
  title: z.string().trim().min(2, c.taskNameError).max(100, c.taskNameError),
  assigneeId: z.string().min(1, c.requiredName),
  dueDate: z.string().refine(value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, c.dateError),
  status: z.enum(['pending', 'done']),
});
