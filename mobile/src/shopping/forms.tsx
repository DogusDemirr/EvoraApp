import { useLocale, formatNumber, uxCopy } from '../i18n/runtime';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { EvoraButton, EvoraText, EvoraTextInput } from '../components/ui';
import { itemFormSchema, listFormSchema, optionalText, parseQuantity } from './validation';
import { shoppingCopy as c } from './copy';
import type { ItemInput, ListInput, ShoppingItem, ShoppingList } from './types';
export function ListForm({ initial, pending, blocked, onSubmit }: { initial?: ShoppingList; pending: boolean; blocked: boolean; onSubmit: (v: ListInput) => void }) {
  useLocale();
  const { control, handleSubmit, formState: { errors } } = useForm<z.infer<typeof listFormSchema>>({ resolver: zodResolver(listFormSchema), defaultValues: { name: initial?.name ?? '', description: initial?.description ?? '' } });
  return <>
    <Controller control={control} name="name" render={({ field }) => <EvoraTextInput label={c.name} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.name?.message} editable={!pending} maxLength={101} />} />
    <Controller control={control} name="description" render={({ field }) => <EvoraTextInput label={c.description} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.description?.message} editable={!pending} multiline maxLength={501} />} />
    <EvoraButton label={c.save} loading={pending} disabled={blocked} onPress={() => { void handleSubmit(v => onSubmit({ name: v.name.trim(), description: optionalText(v.description) }))(); }} />
  </>;
}
export function ItemForm({ initial, pending, blocked, onSubmit }: { initial?: ShoppingItem; pending: boolean; blocked: boolean; onSubmit: (v: ItemInput) => void }) {
  useLocale();
  const { control, handleSubmit, formState: { errors } } = useForm<z.infer<typeof itemFormSchema>>({ resolver: zodResolver(itemFormSchema), defaultValues: { name: initial?.name ?? '', quantity: formatNumber(initial?.quantity ?? 1, { useGrouping: false, maximumFractionDigits: 3 }), unit: initial?.unit ?? '', note: initial?.note ?? '' } });
  const submit = handleSubmit(v => onSubmit({ name: v.name.trim(), quantity: parseQuantity(v.quantity)!, unit: optionalText(v.unit), note: optionalText(v.note) }));
  return <>
    {(['name', 'quantity', 'unit', 'note'] as const).map((key) => <Controller key={key} control={control} name={key} render={({ field }) => <EvoraTextInput label={key === 'name' ? c.product : key === 'quantity' ? c.quantity : key === 'unit' ? c.unit : c.noteField} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors[key]?.message} editable={!pending} keyboardType={key === 'quantity' ? 'decimal-pad' : 'default'} maxLength={key === 'name' ? 101 : key === 'unit' ? 21 : key === 'quantity' ? 16 : 501} multiline={key === 'note'} returnKeyType={key === 'name' ? 'done' : undefined} onSubmitEditing={key === 'name' ? () => { if (!pending && !blocked) void submit(); } : undefined} />} />)}
    <EvoraText muted variant="caption">{uxCopy.decimalHint}</EvoraText>
    <EvoraButton label={initial ? c.save : c.add} loading={pending} disabled={blocked} onPress={() => { void submit(); }} />
  </>;
}
