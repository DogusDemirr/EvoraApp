import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput } from '../components/ui';
import { useLocale } from '../i18n/runtime';
import { currencies } from './types';
import { financeRecordsApi } from './records-api';
import { recordCopy } from './record-copy';
import { useFinanceAction, type FinanceContext } from './record-hooks';
const setupSchema = z.object({ currency: z.enum(currencies), zone: z.string().trim().min(1).max(64) });
export function FinanceSetup({ ctx }: { ctx: FinanceContext }) {
  useLocale(); const c = recordCopy(); const action = useFinanceAction(ctx, 'setup');
  const owner = ctx.scope?.kind === 'Personal' || ctx.houses.data?.find(h => h.id === ctx.house)?.role === 'Owner';
  const [currency, setCurrency] = useState<(typeof currencies)[number]>('TRY');
  const { control, setValue, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(setupSchema), defaultValues: { currency, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } });
  if (!owner) return <EvoraText>{c.ownerOnly}</EvoraText>;
  return <EvoraCard><EvoraText variant="heading">{c.setup}</EvoraText><EvoraText>{c.setupNote}</EvoraText>
    <ChoiceChips label="ISO 4217" value={currency} options={currencies.map(value => ({ value, label: value }))} onChange={value => { setCurrency(value); setValue('currency', value); }} />
    <Controller control={control} name="zone" render={({ field }) => <EvoraTextInput label={c.timezone} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.zone ? c.invalid : undefined} autoCapitalize="none" />} />
    {action.error ? <EvoraText accessibilityRole="alert">{c.error}</EvoraText> : null}
    <EvoraButton label={c.setup} loading={action.pending} onPress={() => { void handleSubmit(values => { if (ctx.scope) void action.run(() => financeRecordsApi.setup(ctx.scope!, values.currency, values.zone), ctx.refresh); })(); }} />
  </EvoraCard>;
}
