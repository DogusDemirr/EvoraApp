import { useLocale, localeTag, uxCopy, uiMessage } from '../i18n/runtime';
import { useState } from 'react';
import { RefreshControl, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { EvoraBadge, EvoraButton, EvoraCard, EvoraEmptyState, EvoraErrorState, EvoraLoading, EvoraModal, EvoraText, styles } from '../components/ui';
import { HouseholdBoundary, HouseholdSelector } from '../households/components';
import { useItems, useLists, useShoppingAction, useShoppingContext, useShoppingDetail, type ShoppingContext } from '../shopping/hooks';
import { shoppingApi } from '../shopping/api';
import { ShoppingError } from '../shopping/api';
import { shoppingCopy as c } from '../shopping/copy';
import { ListForm, ItemForm } from '../shopping/forms';
import type { ShoppingItem, ShoppingList } from '../shopping/types';
import { useShoppingSync } from '../shopping/useShoppingSync';
import { SyncStatus } from '../shopping/SyncStatus';
type Action = ReturnType<typeof useShoppingAction>;
function ServerRecord({ record }: { record: ShoppingList | ShoppingItem }) {
  useLocale();
  return <EvoraCard tone="soft"><View accessible accessibilityLabel={c.serverRecord} style={{ gap: 8 }}>
    <EvoraText variant="label">{c.serverRecord}</EvoraText><EvoraText>{record.name}</EvoraText>
    {'quantity' in record ? <><EvoraText>{`${record.quantity.toLocaleString(localeTag(), { maximumFractionDigits: 3, useGrouping: false })} ${record.unit ?? ''}`.trim()}</EvoraText>{record.note ? <EvoraText>{record.note}</EvoraText> : null}<EvoraText>{record.isCompleted ? c.completed : c.pending}</EvoraText></> : <>{record.description ? <EvoraText>{record.description}</EvoraText> : null}<EvoraText>{record.isArchived ? c.archived : c.active}</EvoraText></>}
    <EvoraText muted variant="caption">{c.reviewHint}</EvoraText>
  </View></EvoraCard>;
}
function Failure({ action, onReload }: { action: Action; onReload?: () => Promise<void> }) {
  useLocale();
  return action.error ? <View style={{ gap: 8 }}><EvoraText accessibilityRole="alert">{uiMessage(action.error.message)}</EvoraText><EvoraButton label={c.reload} loading={action.pending} onPress={() => { void (onReload ? onReload() : action.reload()); }} /></View> : null;
}
function QueryState({ query }: { query: { isPending: boolean; error: Error | null; refetch: () => unknown } }) {
  useLocale();
  return query.error ? <EvoraErrorState title={c.errorTitle} description={query.error.message} action={c.retry} onRetry={() => { void query.refetch(); }} /> : <EvoraLoading label={c.loading} />;
}
export function ShoppingScreen() {
  useLocale();
  const ctx = useShoppingContext();
  return <HouseholdBoundary>{ctx.activeId ? <ShoppingLists key={JSON.stringify(ctx.scope)} ctx={ctx} /> : null}</HouseholdBoundary>;
}
function ShoppingLists({ ctx }: { ctx: ShoppingContext }) {
  useLocale();
  const [archived, setArchived] = useState(false); const q = useLists(ctx, archived); const action = useShoppingAction(ctx);
  const [creating, setCreating] = useState(false);
  const sync = useShoppingSync([[...ctx.scope, 'lists', archived], ...(q.data?.pages.flatMap(p => p.items).map(l => [...ctx.scope, 'items', l.id]) ?? [])], action.pending);
  return <Page mode="shopping" title={c.title} titleMaxLines={2} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}>
    <SyncStatus state={sync} stale={!!q.error} /><HouseholdSelector /><EvoraButton label={c.create} icon="plus" onPress={() => { action.clear(); setCreating(true); }} />
    <EvoraButton label={archived ? c.hideArchive : c.showArchive} variant="ghost" onPress={() => setArchived(!archived)} />
    {!q.data || q.error instanceof ShoppingError && [403, 404].includes(q.error.status ?? 0) ? <QueryState query={q} /> : q.data?.pages[0].totalCount === 0 ? <EvoraEmptyState title={c.empty} description={c.emptyBody} action={c.first} onAction={() => setCreating(true)} icon="bag" /> : q.data?.pages.flatMap(p => p.items).map(list => <ListCard key={list.id} list={list} ctx={ctx} />)}
    {q.error && q.data ? <EvoraButton label={c.retry} onPress={() => { void q.refetch(); }} /> : null}
    {q.hasNextPage ? <EvoraButton label={c.more} loading={q.isFetchingNextPage} onPress={() => { void q.fetchNextPage(); }} /> : null}
    <EvoraModal visible={creating} title={c.create} onClose={() => { if (!action.pending) setCreating(false); }}>
      {creating ? <><ListForm pending={action.pending} blocked={!!action.error} onSubmit={v => { void action.run(() => shoppingApi.create(ctx.activeId!, v), list => { setCreating(false); router.push({ pathname: '/list/[id]', params: { id: list.id } }); }); }} /><Failure action={action} /></> : null}
    </EvoraModal>
  </Page>;
}
function ListCard({ list, ctx }: { list: ShoppingList; ctx: ShoppingContext }) {
  useLocale();
  const items = useItems(ctx, list.id);
  return <EvoraCard><EvoraBadge label={list.isArchived ? c.archived : c.active} tone={list.isArchived ? 'muted' : 'accent'} />
    <EvoraText variant="heading" numberOfLines={3}>{list.name}</EvoraText>{list.description ? <EvoraText muted numberOfLines={3}>{list.description}</EvoraText> : null}
    {items.error ? <><EvoraText muted>{uiMessage(items.error.message)}</EvoraText><EvoraButton label={c.retry} variant="ghost" onPress={() => { void items.refetch(); }} /></> : <EvoraText muted>{items.data ? `${items.data.filter(i => i.isCompleted).length} / ${items.data.length} ${c.progress}` : c.loading}</EvoraText>}
    <EvoraButton label={list.name} accessibilityLabel={`${list.name}: ${c.listOpen}`} variant="secondary" onPress={() => router.push({ pathname: '/list/[id]', params: { id: list.id } })} />
  </EvoraCard>;
}
export function ShoppingDetailScreen({ id }: { id: string }) {
  useLocale();
  const ctx = useShoppingContext();
  return <HouseholdBoundary>{ctx.activeId ? <Detail key={`${JSON.stringify(ctx.scope)}:${id}`} ctx={ctx} id={id} /> : null}</HouseholdBoundary>;
}
function Detail({ ctx, id }: { ctx: ShoppingContext; id: string }) {
  useLocale();
  const list = useShoppingDetail(ctx, id); const items = useItems(ctx, id); const action = useShoppingAction(ctx);
  const [editingList, setEditingList] = useState<ShoppingList | null>(null); const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);
  const [review, setReview] = useState<ShoppingList | ShoppingItem | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; item?: ShoppingItem; list?: ShoppingList } | null>(null);
  const sync = useShoppingSync([[...ctx.scope, 'detail', id], [...ctx.scope, 'items', id]], action.pending);
  const [formKey, setFormKey] = useState(0); const [visible, setVisible] = useState(50);
  const reload = async () => {
    if (!await action.reload()) return;
    const freshList = action.client.getQueryData<ShoppingList>([...ctx.scope, 'detail', id]);
    const freshItems = action.client.getQueryData<ShoppingItem[]>([...ctx.scope, 'items', id]);
    if (editingList && freshList) { setEditingList(old => old ? { ...old, concurrencyToken: freshList.concurrencyToken } : null); setReview(freshList); }
    if (editingItem) { const fresh = freshItems?.find(i => i.id === editingItem.id); if (fresh) { setEditingItem(old => old ? { ...old, concurrencyToken: fresh.concurrencyToken } : null); setReview(fresh); } else { setEditingItem(null); setReview(null); } }
    setConfirm(null);
  };
  const listValue = list.data;
  const denied = [list.error, items.error].some(e => e instanceof ShoppingError && [403, 404].includes(e.status ?? 0));
  const blocked = action.pending || !!action.error || !!list.error || !!items.error;
  return <Page mode="shopping" title={list.error ? c.title : listValue?.name ?? c.title} titleMaxLines={3} back refreshControl={<RefreshControl refreshing={list.isRefetching || items.isRefetching} onRefresh={() => { void reload(); }} />}>
    {!listValue || !items.data || denied ? <><QueryState query={list.error || list.isPending ? list : items} /><EvoraButton label={c.returnLists} variant="ghost" onPress={() => router.replace('/(tabs)/shopping')} /></> : <>
      <SyncStatus state={sync} stale={!!list.error || !!items.error} />
      {list.error || items.error ? <EvoraButton label={c.retry} onPress={() => { void reload(); }} /> : null}
      <EvoraBadge label={listValue.isArchived ? c.archived : c.active} />{listValue.description ? <EvoraText>{listValue.description}</EvoraText> : null}
      <EvoraText accessibilityRole="progressbar" accessibilityLabel={uxCopy.progress} accessibilityValue={{ min: 0, max: Math.max(items.data.length, 1), now: items.data.filter(i => i.isCompleted).length }}>{`${items.data.filter(i => i.isCompleted).length} / ${items.data.length} ${c.progress}`}</EvoraText>
      <Failure action={action} onReload={reload} />
      {listValue.isArchived ? <EvoraText>{c.readonly}</EvoraText> : null}<View style={{ display: listValue.isArchived ? 'none' : 'flex' }} importantForAccessibility={listValue.isArchived ? 'no-hide-descendants' : 'auto'}><EvoraCard><ItemForm key={formKey} pending={action.pending} blocked={blocked || listValue.isArchived} onSubmit={v => { void action.run(() => shoppingApi.add(ctx.activeId!, id, v), () => setFormKey(k => k + 1)); }} /></EvoraCard></View>
      {!items.data.length ? listValue.isArchived ? <EvoraText>{c.noItemsArchive}</EvoraText> : <EvoraText>{c.emptyItemsBody}</EvoraText> : items.data.slice(0, visible).map(item => <EvoraCard key={item.id}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={item.name} accessibilityState={{ checked: item.isCompleted, disabled: blocked || listValue.isArchived, busy: action.pending }} disabled={blocked || listValue.isArchived} onPress={() => { void action.run(() => shoppingApi.complete(ctx.activeId!, id, item.id, !item.isCompleted, item.concurrencyToken)); }} style={{ minHeight: 52, justifyContent: 'center' }}>
          <EvoraText variant="label">{item.isCompleted ? '✓ ' : '○ '}{item.name}</EvoraText><EvoraText muted>{`${item.quantity.toLocaleString(localeTag(), { maximumFractionDigits: 3, useGrouping: false })}${item.unit ? ' ' + item.unit : ''}`}</EvoraText>
        </Pressable>{item.note ? <EvoraText>{item.note}</EvoraText> : null}
        {item.isCompleted && item.completedAtUtc ? <EvoraText muted variant="caption">{`${c.completionDate} ${new Date(item.completedAtUtc).toLocaleString(localeTag())}`}</EvoraText> : null}
        {!listValue.isArchived ? <View style={styles.wrap}><EvoraButton label={c.edit} accessibilityLabel={`${item.name}: ${c.edit}`} variant="ghost" disabled={blocked} onPress={() => { setReview(null); setEditingItem(item); }} /><EvoraButton label={c.remove} accessibilityLabel={`${item.name}: ${c.remove}`} variant="danger" disabled={blocked} onPress={() => setConfirm({ title: c.removeItem, item })} /></View> : null}
      </EvoraCard>)}
      {items.data.length > visible ? <EvoraButton label={c.more} onPress={() => setVisible(n => n + 50)} /> : null}
      <EvoraButton label={listValue.isArchived ? c.restore : c.archive} variant="secondary" disabled={blocked} onPress={() => { void action.run(() => shoppingApi.archive(ctx.activeId!, id, !listValue.isArchived, listValue.concurrencyToken)); }} />
      {!listValue.isArchived ? <><EvoraButton label={c.editList} disabled={blocked} variant="secondary" onPress={() => { setReview(null); setEditingList(listValue); }} /><EvoraButton label={c.removeList} disabled={blocked} variant="danger" onPress={() => setConfirm({ title: c.removeList, list: listValue })} /></> : null}
      <EvoraModal visible={!!editingList} title={c.editList} onClose={() => { if (!action.pending) { setEditingList(null); setReview(null); } }}>
        {editingList && review?.id === editingList.id ? <ServerRecord record={review} /> : null}
        {editingList ? <ListForm initial={editingList} pending={action.pending} blocked={blocked || listValue.isArchived} onSubmit={v => { void action.run(() => shoppingApi.update(ctx.activeId!, id, v, editingList.concurrencyToken), () => setEditingList(null)); }} /> : null}<Failure action={action} onReload={reload} />
      </EvoraModal>
      <EvoraModal visible={!!editingItem} title={c.editItem} onClose={() => { if (!action.pending) { setEditingItem(null); setReview(null); } }}>
        {editingItem && review?.id === editingItem.id ? <ServerRecord record={review} /> : null}
        {editingItem ? <ItemForm key={editingItem.id} initial={editingItem} pending={action.pending} blocked={blocked || listValue.isArchived} onSubmit={v => { void action.run(() => shoppingApi.edit(ctx.activeId!, id, editingItem.id, v, editingItem.concurrencyToken), () => setEditingItem(null)); }} /> : null}<Failure action={action} onReload={reload} />
      </EvoraModal>
      <EvoraModal visible={!!confirm} title={uiMessage(confirm?.title ?? c.remove)} description={c.confirmBody} onClose={() => { if (!action.pending) setConfirm(null); }}>
        <Failure action={action} onReload={reload} /><EvoraButton label={c.confirm} variant="danger" loading={action.pending} disabled={!!action.error} onPress={() => {
          if (confirm?.item) { const item = confirm.item; void action.run(() => shoppingApi.removeItem(ctx.activeId!, id, item.id, item.concurrencyToken), () => setConfirm(null)); }
          else if (confirm?.list) { const version = confirm.list.concurrencyToken; void action.run(() => shoppingApi.remove(ctx.activeId!, id, version), () => { setConfirm(null); router.replace('/(tabs)/shopping'); }); }
        }} />
      </EvoraModal>
    </>}
  </Page>;
}
