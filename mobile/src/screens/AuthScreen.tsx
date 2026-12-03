import { useLocale, uiMessage, uxCopy } from '../i18n/runtime';
import { useEffect, useRef, useState } from 'react';
import { flow } from '../diagnostics/flow';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Page } from '../components/Page';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput } from '../components/ui';
import { copy as c } from '../i18n';
import { authCopy as a } from '../auth/copy';
import { login, register, useLogin } from '../auth/hooks';
import { formError } from '../auth/formErrors';
import { useAuthStore } from '../auth/store';
import { useAppTheme } from '../theme/useAppTheme';
import { RegistrationSuccess } from './RegistrationSuccess';

export const passwordSchema = z.string().min(12, a.passwordRule).max(128, a.passwordRule).refine(value => new Set(value).size >= 4, a.passwordRule);
export function AuthScreen({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  useLocale();
  const signup = mode === 'sign-up';
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { flow.emit('login.mount', { target: signup ? '/sign-up' : '/sign-in' }); return () => { flow.emit('login.unmount', { target: signup ? '/sign-up' : '/sign-in' }); }; }, [signup]);
  const { colors } = useAppTheme();
  const submitted = useRef(false);
  const [registered, setRegistered] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const sessionMessage = useAuthStore(state => state.message);
  const authenticating = useAuthStore(state => state.status === 'authenticating');
  const mutation = useLogin();
  const schema = z.object({
    name: z.string().trim().min(2, c.requiredName).max(100, c.requiredName),
    email: z.email(c.validEmail).max(254, c.validEmail),
    password: passwordSchema, confirmation: z.string(),
  }).refine(values => !signup || values.password === values.confirmation, { path: ['confirmation'], message: c.passwordMatch });
  const { control, handleSubmit, setError, resetField, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { name: signup ? '' : 'Login', email: '', password: '', confirmation: '' } });
  const submitForm = handleSubmit(async values => {
    setFailure(null);
    try {
      await mutation.mutateAsync(() => signup ? register({ email: values.email.trim(), password: values.password, displayName: values.name }) : login({ email: values.email.trim(), password: values.password }));
      if (signup && mounted.current) setRegistered(true);
      // Login routing belongs to the guard, only after /me + SecureStore succeed.
    } catch (error) {
      if (!mounted.current) return;
      const result = formError(error, signup); setFailure(result.message);
      // Current backend ProblemDetails has no field map. Mark the submitted fields
      // for review without displaying arbitrary server text or inventing a precise cause.
      if (result.invalidFields) {
        setError('email', { message: a.reviewEmail });
        setError('password', { message: a.reviewPassword });
        if (signup) setError('name', { message: a.reviewName });
      }
    }
    finally { if (mounted.current) { resetField('password', { keepError: true }); resetField('confirmation'); mutation.reset(); } }
  });
  const submit = async () => {
    if (submitted.current || authenticating) return;
    submitted.current = true;
    try { await submitForm(); }
    catch (error) { flow.emit('login.failure', { outcome: 'failed' }); if (mounted.current) setFailure(formError(error, signup).message); }
    finally { submitted.current = false; }
  };
  if (registered) return <RegistrationSuccess onSignIn={() => router.replace('/sign-in')} />;
  return <Page mode="auth" title={signup ? c.signUpTitle : c.signInTitle} subtitle={signup ? c.signUp : c.signIn} back>
    <EvoraCard tone="soft"><EvoraText variant="caption">{a.note}</EvoraText></EvoraCard>
    {signup ? <EvoraCard tone="soft"><EvoraText>{uxCopy.legalBefore}</EvoraText><EvoraButton label={uxCopy.kvkk} accessibilityRole="link" variant="ghost" onPress={() => router.push('/legal/kvkk')} /><EvoraButton label={uxCopy.privacy} accessibilityRole="link" variant="ghost" onPress={() => router.push('/legal/privacy')} /></EvoraCard> : null}
    <View style={{ gap: 20 }}>
      {signup ? <Controller control={control} name="name" render={({ field }) => <EvoraTextInput label={c.name} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.name?.message} maxLength={100} autoComplete="name" />} /> : null}
      <Controller control={control} name="email" render={({ field }) => <EvoraTextInput label={c.email} placeholder={c.emailPlaceholder} value={field.value} onChangeText={value => field.onChange(value.trim())} onBlur={field.onBlur} error={errors.email?.message} maxLength={254} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />} />
      <Controller control={control} name="password" render={({ field }) => <EvoraTextInput label={c.password} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.password?.message} hint={signup ? a.passwordRule : undefined} maxLength={128} secureTextEntry autoComplete="off" />} />
      {signup ? <Controller control={control} name="confirmation" render={({ field }) => <EvoraTextInput label={c.confirmPassword} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.confirmation?.message} maxLength={128} secureTextEntry autoComplete="off" />} /> : null}
      {failure || (Object.keys(errors).length === 0 && sessionMessage) ? <EvoraCard style={{ backgroundColor: colors.dangerSoft, borderColor: colors.danger }}>
        <EvoraText variant="label" style={{ color: colors.danger }}>{signup ? a.registerErrorTitle : a.loginErrorTitle}</EvoraText>
        <EvoraText accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{uiMessage(failure ?? sessionMessage)}</EvoraText>
      </EvoraCard> : null}
      <EvoraButton label={signup ? a.register : a.login} onPress={submit} loading={isSubmitting || authenticating} />
      {!signup ? <EvoraButton variant="ghost" label={a.forgot} onPress={() => router.push('/forgot-password')} /> : null}
      <EvoraButton variant="ghost" label={signup ? a.login : a.register} disabled={isSubmitting || authenticating} onPress={() => router.replace(signup ? '/sign-in' : '/sign-up')} />
    </View>
  </Page>;
}
