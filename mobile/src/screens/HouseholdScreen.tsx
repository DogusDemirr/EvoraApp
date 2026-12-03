import { useLocale, localeTag, uxCopy, uiMessage } from '../i18n/runtime';
import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AppState, Share, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Page } from '../components/Page';
import { EvoraAvatar, EvoraBadge, EvoraButton, EvoraCard, EvoraModal, EvoraText, EvoraTextInput, styles } from '../components/ui';
import { householdCopy as c } from '../households/copy';
import { householdApi } from '../households/api';
import { HouseholdQueryFeedback } from '../households/QueryFeedback';
import { useHouseholdAction, useHouseholdDetail, useHouseholdMembers, useHouseholds } from '../households/hooks';
import { HouseholdBoundary, HouseholdSelector } from '../households/components';
import { invitationLink } from '../households/invitation';
import type { Household, Invitation, Member } from '../households/types';

export function HouseholdScreen() {
  useLocale();
  const houses = useHouseholds();
  return <HouseholdBoundary>{houses.activeId ? <HouseholdDetails key={`${houses.user?.id}:${houses.scope[2]}:${houses.activeId}`} id={houses.activeId} /> : null}</HouseholdBoundary>;
}
function HouseholdDetails({ id }: { id: string }) {
  useLocale();
  const house = useHouseholdDetail(id); const members = useHouseholdMembers(id);
  return <Page mode="household" title={c.title} subtitle={c.subtitle} back>
    <HouseholdSelector />
    {house.isPending || members.isPending || house.isError || members.isError ? <HouseholdQueryFeedback queries={[house, members]} onReturn={() => router.replace('/households')} /> : house.data && members.data ? <HouseholdContent house={house.data} members={members.data} /> : null}
  </Page>;
}
function HouseholdContent({ house, members }: { house: Household; members: Member[] }) {
  useLocale();
  const houses = useHouseholds(); const client = useQueryClient(); const action = useHouseholdAction();
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false); const [name, setName] = useState(house.name); const [description, setDescription] = useState(house.description ?? '');
  const [version, setVersion] = useState(house.concurrencyToken); const [maxUses, setMaxUses] = useState('1');
  const [invites, setInvites] = useState<Omit<Invitation, 'token'>[]>([]);
  const [secret, setSecret] = useState<string | null>(null); const [copying, setCopying] = useState(false); const [shareError, setShareError] = useState(false);
  const [confirm, setConfirm] = useState<{ title: () => string; work: () => Promise<unknown>; notice: string } | null>(null);
  const owner = house.role === 'Owner';
  useFocusEffect(useCallback(() => () => { setSecret(null); setCopying(false); }, []));
  useEffect(() => { if (!owner) { setSecret(null); setInvites([]); setConfirm(null); setEditing(false); } }, [owner]);
  useEffect(() => {
    if (!secret) return;
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') { setSecret(null); setCopying(false); } });
    return () => subscription.remove();
  }, [secret]);
  const refresh = () => client.invalidateQueries({ queryKey: houses.scope });
  const completed = async (message: string) => { setNotice(message); setConfirm(null); setEditing(false); await refresh(); };
  return <>
    <EvoraCard tone="soft"><EvoraText variant="title">{house.name}</EvoraText>{house.description ? <EvoraText>{house.description}</EvoraText> : null}<EvoraBadge label={owner ? c.owner : c.member} /></EvoraCard>
    {notice ? <EvoraText accessibilityLiveRegion="polite">{uiMessage(notice)}</EvoraText> : null}
    {action.error ? <EvoraText accessibilityRole="alert">{uiMessage(action.error)}</EvoraText> : null}
    <EvoraText variant="heading">{c.members}</EvoraText>
    <EvoraCard>{members.map(m => <View key={m.id} style={{ gap: 8 }}><View style={styles.row}><EvoraAvatar name={m.displayName} initials={Array.from(m.displayName)[0] ?? '?'} /><EvoraText style={{ flex: 1 }}>{m.displayName}</EvoraText><EvoraBadge label={m.role === 'Owner' ? c.owner : c.member} tone="muted" /></View>
      {owner && m.role !== 'Owner' ? <View style={styles.wrap}>
        <EvoraButton label={c.remove} accessibilityLabel={`${m.displayName}: ${c.remove}`} disabled={action.pending} variant="danger" onPress={() => setConfirm({ title: () => `${m.displayName}: ${c.remove}`, work: () => householdApi.remove(house.id, m.id), notice: c.removed })} />
        <EvoraButton label={c.transfer} accessibilityLabel={`${m.displayName}: ${c.transfer}`} disabled={action.pending} variant="secondary" onPress={() => setConfirm({ title: () => `${m.displayName}: ${c.transfer}`, work: () => householdApi.transfer(house.id, m.id, house.concurrencyToken), notice: c.transferred })} />
      </View> : null}
    </View>)}</EvoraCard>
    {owner ? <>
      <EvoraButton label={c.edit} variant="secondary" disabled={action.pending} onPress={() => { setName(house.name); setDescription(house.description ?? ''); setVersion(house.concurrencyToken); setEditing(true); }} />
      {editing ? <EvoraCard><EvoraTextInput label={c.name} value={name} onChangeText={setName} maxLength={100} editable={!action.pending} /><EvoraTextInput label={c.description} value={description} onChangeText={setDescription} maxLength={500} multiline editable={!action.pending} />
        <EvoraButton label={c.save} loading={action.pending} disabled={name.trim().length < 2} onPress={() => { void action.run(() => householdApi.update(house.id, name.trim(), description.trim() || null, version), () => completed(c.saved)); }} />
      </EvoraCard> : null}
      <EvoraCard><EvoraText>{c.inviteNote}</EvoraText><EvoraTextInput label={c.uses} value={maxUses} onChangeText={setMaxUses} keyboardType="number-pad" maxLength={2} editable={!action.pending} />
        <EvoraButton label={c.invite} loading={action.pending} disabled={!/^([1-9]|1\d|20)$/.test(maxUses)} onPress={() => { void action.run(() => householdApi.invite(house.id, Number(maxUses)), async invite => {
          setInvites(old => [...old, { id: invite.id, expiresAtUtc: invite.expiresAtUtc, maxUses: invite.maxUses }]);
          setSecret(invite.token); setCopying(false); setShareError(false); await refresh();
        }); }} />
      </EvoraCard>
      <EvoraText variant="heading">{c.recent}</EvoraText><EvoraText muted>{c.recentNote}</EvoraText>
      {invites.map(invite => <EvoraCard key={invite.id}><EvoraText>{c.expires}: {new Date(invite.expiresAtUtc).toLocaleString(localeTag())}</EvoraText><EvoraText>{c.uses}: {invite.maxUses}</EvoraText><EvoraButton label={c.revoke} variant="danger" disabled={action.pending} onPress={() => setConfirm({ title: () => c.revoke, work: async () => { await householdApi.revoke(house.id, invite.id); setInvites(old => old.filter(i => i.id !== invite.id)); setSecret(null); }, notice: c.revoked })} /></EvoraCard>)}
      <EvoraText muted>{c.lastOwner}</EvoraText>
    </> : <EvoraButton label={c.leave} variant="danger" disabled={action.pending} onPress={() => setConfirm({ title: () => c.leave, work: () => householdApi.leave(house.id), notice: c.left })} />}
    <EvoraButton label={c.refresh} variant="ghost" onPress={() => { setEditing(false); void refresh(); }} />
    <EvoraModal visible={!!confirm} title={confirm?.title() ?? c.confirm} description={c.confirmBody} onClose={() => { if (!action.pending) setConfirm(null); }}>
      {action.error ? <EvoraText accessibilityRole="alert">{uiMessage(action.error)}</EvoraText> : null}
      <EvoraButton label={c.confirm} variant="danger" loading={action.pending} onPress={() => { if (confirm) void action.run(confirm.work, () => completed(confirm.notice)); }} />
    </EvoraModal>
    <EvoraModal visible={!!secret && owner} title={c.invite} description={c.inviteNote} onClose={() => { setSecret(null); setCopying(false); }}>
      <EvoraButton label={c.share} onPress={() => {
        if (!secret) return;
        void Share.share({ message: invitationLink(secret), title: c.shareTitle }).catch(() => { setShareError(true); setCopying(true); });
      }} />
      {invites.at(-1) ? <EvoraText>{c.expires}: {new Date(invites.at(-1)!.expiresAtUtc).toLocaleString(localeTag())}</EvoraText> : null}
      {shareError ? <EvoraText accessibilityRole="alert">{c.shareError}</EvoraText> : null}
      <EvoraButton label={c.copy} variant="secondary" onPress={() => setCopying(true)} />
      {copying && secret ? <><EvoraText>{c.copiedHint}</EvoraText><EvoraText selectable accessibilityLabel={uxCopy.invitationLabel}>{invitationLink(secret)}</EvoraText></> : null}
    </EvoraModal>
  </>;
}
