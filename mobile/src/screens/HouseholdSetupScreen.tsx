import { useLocale } from '../i18n/runtime';
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Page } from '../components/Page';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput, styles } from '../components/ui';
import { householdCopy as c } from '../households/copy';
import { householdApi } from '../households/api';
import { useHouseholdAction, useHouseholds } from '../households/hooks';
import { invitationToken } from '../households/invitation';
import { useHouseholdStore } from '../households/store';
import type { Household } from '../households/types';
import { session } from '../lib/http';
import { authCopy } from '../auth/copy';

export function HouseholdSetupScreen() {
  useLocale();
  const houses = useHouseholds(); const client = useQueryClient(); const action = useHouseholdAction(false);
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [code, setCode] = useState('');
  const [validation, setValidation] = useState<string | null>(null); const [success, setSuccess] = useState<string | null>(null);
  async function accepted(house: Household) {
    if (!houses.user) return;
    client.setQueryData<Household[]>([...houses.scope, 'list'], old => [...(old ?? []).filter(h => h.id !== house.id), house]);
    useHouseholdStore.getState().select(houses.user.id, house.id);
    setCode(''); setSuccess(mode === 'create' ? c.created : c.joined);
    await client.invalidateQueries({ queryKey: houses.scope });
  }
  const submit = () => {
    setValidation(null);
    if (mode === 'create') {
      if (name.trim().length < 2 || name.trim().length > 100 || Array.from(name).some(ch => ch.charCodeAt(0) < 32 || (ch.charCodeAt(0) >= 127 && ch.charCodeAt(0) <= 159))) { setValidation(c.nameRule); return; }
      if (description.length > 500) { setValidation(c.descriptionRule); return; }
      void action.run(() => householdApi.create(name.trim(), description.trim() || null), accepted);
    } else {
      const token = invitationToken(code); if (!token) { setValidation(c.invalid); return; }
      setCode(''); void action.run(() => householdApi.accept(token), accepted, true);
    }
  };
  return <Page mode="household" title="Haneni kur" subtitle={c.solo} back={!!houses.data?.length}>
    {success ? <EvoraCard tone="soft"><EvoraText accessibilityLiveRegion="polite">{success}</EvoraText><EvoraButton label={c.continue} onPress={() => router.replace('/(tabs)/today')} /></EvoraCard> : <>
      <View style={styles.wrap}><EvoraButton label={c.create} disabled={action.pending} variant={mode === 'create' ? 'primary' : 'secondary'} onPress={() => { setMode('create'); setCode(''); setValidation(null); action.clearError(); }} /><EvoraButton label={c.join} disabled={action.pending} variant={mode === 'join' ? 'primary' : 'secondary'} onPress={() => { setMode('join'); setValidation(null); action.clearError(); }} /></View>
      <EvoraCard>{mode === 'create' ? <><EvoraTextInput label={c.name} value={name} onChangeText={setName} maxLength={100} editable={!action.pending} /><EvoraTextInput label={c.description} value={description} onChangeText={setDescription} maxLength={500} multiline editable={!action.pending} /><EvoraText muted>{c.solo}</EvoraText></> : <EvoraTextInput label={c.token} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} autoComplete="off" secureTextEntry maxLength={600} editable={!action.pending} hint={c.tokenHint} />}
        {validation || action.error ? <EvoraText accessibilityRole="alert">{validation ?? action.error}</EvoraText> : null}
        <EvoraButton label={mode === 'create' ? c.create : c.accept} onPress={submit} loading={action.pending} />
      </EvoraCard>
    </>}
    <EvoraButton label={c.refresh} variant="ghost" onPress={() => { void houses.refetch(); }} />
    {!success && houses.data?.length ? <EvoraButton label={c.continue} variant="ghost" onPress={() => router.replace('/(tabs)/today')} /> : null}
    <EvoraButton label={authCopy.logout} variant="ghost" disabled={action.pending} onPress={() => { void session.logout(); }} />
  </Page>;
}
