import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { transpileModule, ModuleKind } from 'typescript';
import { localFields, localToUtc, localDayEnd } from '../src/tasks/dates';
import { initialValues, taskFormSchema, taskInput } from '../src/tasks/validation';
import { tasks } from './task-fixture';
const source = transpileModule(readFileSync(resolve('src/tasks/dates.ts'), 'utf8'), { compilerOptions: { module: ModuleKind.CommonJS } }).outputText;
function inZone(zone: string, expression: string) {
  const code = `const module={exports:{}};const exports=module.exports;const require=()=>({taskCopy:{noDue:'none'}});${source};process.stdout.write(JSON.stringify(${expression}));`;
  return JSON.parse(execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ: zone }, encoding: 'utf8' }));
}
it.each([
  ['Europe/Istanbul', '2026-01-31', '09:00', '2026-01-31T06:00:00.000Z'],
  ['America/New_York', '2026-01-31', '09:00', '2026-01-31T14:00:00.000Z'],
  ['UTC', '2026-01-31', '09:00', '2026-01-31T09:00:00.000Z'],
])('%s converts local fields to actual UTC without hardcoded Turkey offset', (zone, date, time, expected) => {
  expect(inZone(zone, `exports.localToUtc('${date}','${time}')`)).toBe(expected);
});
it.each(['2026-03-08,02:30', '2026-11-01,01:30'])('rejects nonexistent/ambiguous New York time %s', value => {
  const [date, time] = value.split(','); expect(inZone('America/New_York', `exports.localToUtc('${date}','${time}') ?? 'invalid'`)).toBe('invalid');
});
it.each(['2026-11-01T05:30:12.123Z', '2026-11-01T06:30:12.123Z'])('preserves an existing known UTC instant %s even when its local clock time is ambiguous', known => {
  expect(inZone('America/New_York', `exports.resolveTaskDue(exports.localFields('${known}'),'${known}')`)).toBe(known);
});
it.each(['2026-02-28T08:00:00Z', '2026-03-31T08:00:00Z', '2024-02-29T08:00:00Z'])('displays backend month-end result %s without calculating a different occurrence', date => {
  expect(localFields(date)).toEqual(expect.objectContaining({ date: expect.any(String), time: expect.any(String) }));
  expect(inZone('UTC', `exports.localFields('${date}').date`)).toBe(date.slice(0, 10));
});
it.each([['2026-02-30', '09:00'], ['1999-12-31', '09:00'], ['9999-01-01', '09:00'], ['2026-01-01', '24:00'], ['', '09:00'], ['2026-01-01', '']])('rejects invalid date/time %s %s', (date, time) => expect(localToUtc(date, time)).toBeUndefined());
it('allows an optional absent date and derives local day-end correctly', () => {
  expect(localToUtc('', '')).toBeNull(); expect(localFields(null)).toEqual({ date: '', time: '' });
  const end = new Date(localDayEnd(new Date(2026, 0, 31, 12))); expect(end.getHours()).toBe(23); expect(end.getDate()).toBe(31);
});
it.each(['None', 'Daily', 'Weekly', 'Monthly'] as const)('validates %s without a client recurrence calculator', recurrenceType => {
  const form = { ...initialValues(), title: 'Çöpü çıkar', recurrenceType, date: '2026-01-31', time: '09:00' };
  expect(taskFormSchema.safeParse(form).success).toBe(true); expect(taskInput(form).recurrenceType).toBe(recurrenceType);
});
it.each(['0', '-1', '367', '1.5', 'abc'])('rejects interval %s', recurrenceInterval => expect(taskFormSchema.safeParse({ ...initialValues(), title: 'Task', recurrenceType: 'Daily', recurrenceInterval }).success).toBe(false));
it('enforces required recurring due date and title/description bounds', () => {
  expect(taskFormSchema.safeParse({ ...initialValues(), title: '', recurrenceType: 'Daily' }).success).toBe(false);
  expect(taskFormSchema.safeParse({ ...initialValues(), title: 'a'.repeat(151) }).success).toBe(false);
  expect(taskFormSchema.safeParse({ ...initialValues(), title: 'a', description: 'a'.repeat(2001) }).success).toBe(false);
});
it('preserves server seconds and fractions when only text is edited', () => {
  const t = { ...tasks[0], dueAtUtc: '2026-01-31T08:00:12.1234567Z' };
  const values = { ...initialValues(t), title: 'Edited' }; expect(taskInput(values, t).dueAtUtc).toBe(t.dueAtUtc);
});
