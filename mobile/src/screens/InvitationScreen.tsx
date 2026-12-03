import { useLocale } from '../i18n/runtime';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Page } from '../components/Page';
import { EvoraButton, EvoraCard, EvoraLoading, EvoraText, EvoraTextInput } from '../components/ui';
import { useAuthStore } from '../auth/store';
import { householdCopy as c } from '../households/copy';
import { clearInvitation, invitationToken, peekInvitation, invitationSnapshot, invitationServerSnapshot, subscribeInvitation } from '../households/invitation';
import { householdApi } from '../households/api';
import { useHouseholdAction, useHouseholds } from '../households/hooks';
import { useHouseholdStore } from '../households/store';
import type { Household } from '../households/types';
import { authCopy } from '../auth/copy';

export function InvitationScreen() {
  useLocale();
  const status = useAuthStore(s => s.status); const houses = useHouseholds(); const action = useHouseholdAction(false); const client = useQueryClient();
  const [input, setInput] = useState(''); const [validation, setValidation] = useState(false); const [done, setDone] = useState(false);
  const { intent } = useSyncExternalStore(subscribeInvitation, invitationSnapshot, invitationServerSnapshot);
  const clearError = action.clearError;
  useEffect(() => { setInput(''); setValidation(false); setDone(false); clearError(); }, [intent, clearError]);
  useEffect(() => { if (status !== 'authenticated') { setInput(''); setDone(false); } }, [status]);
  const cancel = () => { clearInvitation(); setInput(''); router.replace(status === 'authenticated' ? '/(tabs)/today' : '/sign-in'); };
  return <Page mode="household" title={c.inviteTitle}>
    {status === 'restoring' || status === 'signing-out' || status === 'storage-error' ? <EvoraLoading /> : status !== 'authenticated' ? <EvoraCard><EvoraText>{c.loginFirst}</EvoraText><EvoraText muted>{c.pending}</EvoraText><EvoraButton label={authCopy.login} onPress={() => router.push('/sign-in')} /></EvoraCard> : done ? <EvoraCard><EvoraText accessibilityLiveRegion="polite">{c.joined}</EvoraText><EvoraButton label={c.continue} onPress={() => router.replace('/(tabs)/today')} /></EvoraCard> : <EvoraCard>
      {peekInvitation() ? <EvoraText>{c.pending}</EvoraText> : <EvoraTextInput label={c.token} value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false} autoComplete="off" secureTextEntry maxLength={600} hint={c.tokenHint} />}
      {validation || action.error ? <EvoraText accessibilityRole="alert">{validation ? c.invalid : action.error}</EvoraText> : null}
      <EvoraButton label={c.accept} loading={action.pending} onPress={() => {
        const token = peekInvitation() ?? invitationToken(input); setValidation(!token); if (!token) return;
        const startedIntent = invitationSnapshot().intent;
        setInput('');
        void action.run(async () => {
          try { return await householdApi.accept(token); }
          catch (error) { if (invitationSnapshot().intent !== startedIntent) return null; throw error; }
        }, async house => {
          // An older acceptance may finish on the server. Refresh membership, but do not
          // clear or auto-accept a newer link, or display the older result as its success.
          if (!house || invitationSnapshot().intent !== startedIntent) { await client.invalidateQueries({ queryKey: houses.scope }); return; }
          clearInvitation(); setDone(true);
          client.setQueryData<Household[]>([...houses.scope, 'list'], old => [...(old ?? []).filter(h => h.id !== house.id), house]);
          if (houses.user) useHouseholdStore.getState().select(houses.user.id, house.id);
          await client.invalidateQueries({ queryKey: houses.scope });
        }, true);
      }} />
    </EvoraCard>}
    <EvoraButton label={c.cancel} variant="ghost" disabled={action.pending} onPress={cancel} />
  </Page>;
}
