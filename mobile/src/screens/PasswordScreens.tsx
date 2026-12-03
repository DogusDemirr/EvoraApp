import { useLocale, uiMessage } from '../i18n/runtime';
import { useState } from 'react';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Page } from '../components/Page';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput } from '../components/ui';
import { copy as c } from '../i18n';
import { authCopy as a } from '../auth/copy';
import { authApi, session, useLogin } from '../auth/hooks';
import { safeError } from '../auth/errors';
import { passwordSchema } from './AuthScreen';

export function PasswordScreen({ reset = false }: { reset?: boolean }) {
  useLocale();
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const mutation = useLogin();
  const schema = z.object({
    email: reset ? z.string() : z.email(c.validEmail).max(254, c.validEmail),
    token: reset ? z.string().regex(/^[A-Za-z0-9_-]{86}$/, a.resetInvalid) : z.string(),
    password: reset ? passwordSchema : z.string(), confirmation: z.string(),
  }).refine(value => !reset || value.password === value.confirmation, { path: ['confirmation'], message: c.passwordMatch });
  const { control, handleSubmit, resetField, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', token: '', password: '', confirmation: '' } });
  const submit = handleSubmit(async values => {
    setMessage(null); setSuccess(false);
    try {
      await mutation.mutateAsync(async () => {
        if (reset) { await authApi.reset(values.token, values.password); await session.logout(); }
        else await authApi.forgot(values.email.trim());
      });
      setSuccess(true); setMessage(reset ? a.resetDone : a.forgotAccepted);
    } catch (error) { setMessage(safeError(error).message); }
    finally { resetField('token'); resetField('password'); resetField('confirmation'); mutation.reset(); }
  });
  return <Page mode="auth" title={reset ? a.reset : a.forgot} back>
    <EvoraCard tone="soft"><EvoraText>{a.note}</EvoraText>{__DEV__ ? <EvoraText variant="caption">{a.devNote}</EvoraText> : null}</EvoraCard>
    {reset ? <>
      <Controller control={control} name="token" render={({ field }) => <EvoraTextInput label={a.resetToken} hint={a.resetHint} value={field.value} onChangeText={field.onChange} error={errors.token?.message} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={86} />} />
      <Controller control={control} name="password" render={({ field }) => <EvoraTextInput label={c.password} hint={a.passwordRule} value={field.value} onChangeText={field.onChange} error={errors.password?.message} secureTextEntry maxLength={128} autoComplete="off" />} />
      <Controller control={control} name="confirmation" render={({ field }) => <EvoraTextInput label={c.confirmPassword} value={field.value} onChangeText={field.onChange} error={errors.confirmation?.message} secureTextEntry maxLength={128} autoComplete="off" />} />
    </> : <Controller control={control} name="email" render={({ field }) => <EvoraTextInput label={c.email} value={field.value} onChangeText={value => field.onChange(value.trim())} error={errors.email?.message} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} autoComplete="email" />} />}
    {message ? <EvoraText accessibilityRole={success ? undefined : 'alert'} accessibilityLiveRegion="polite">{uiMessage(message)}</EvoraText> : null}
    <EvoraButton label={reset ? a.reset : a.send} loading={isSubmitting} disabled={success && reset} onPress={submit} />
    {!reset ? <EvoraButton label={a.reset} variant="secondary" onPress={() => router.push('/reset-password')} /> : null}
    <EvoraButton label={a.login} variant="ghost" onPress={() => router.replace('/sign-in')} />
  </Page>;
}
