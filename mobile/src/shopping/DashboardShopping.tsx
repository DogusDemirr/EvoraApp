import { useLocale, uxCopy, uiMessage } from '../i18n/runtime';
import { router } from 'expo-router';
import { EvoraButton, EvoraCard, EvoraText } from '../components/ui';
import { useItems, useLists, useShoppingContext, type ShoppingContext } from './hooks';
import { shoppingCopy as c } from './copy';
import { useShoppingSync } from './useShoppingSync';
import { SyncStatus } from './SyncStatus';
import { copy } from '../i18n';
export function DashboardShopping() {
  useLocale();
  const ctx = useShoppingContext();
  return ctx.activeId ? <Summary key={JSON.stringify(ctx.scope)} ctx={ctx} /> : null;
}
function Summary({ ctx }: { ctx: ShoppingContext }) {
  useLocale();
  const lists = useLists(ctx); const first = lists.data?.pages[0].items[0]; const items = useItems(ctx, first?.id ?? '');
  const sync = useShoppingSync([[...ctx.scope, 'lists', false], ...(first ? [[...ctx.scope, 'items', first.id]] : [])]);
  return <EvoraCard><SyncStatus state={sync} stale={!!lists.error || !!items.error} /><EvoraText variant="heading">{c.title}</EvoraText>
    <EvoraText muted>{lists.error ? uiMessage(lists.error.message) : lists.data ? uxCopy.listCount(lists.data.pages[0].totalCount) : c.loading}</EvoraText>
    {first && !lists.error ? <><EvoraText variant="label" numberOfLines={2}>{first.name}</EvoraText><EvoraText muted>{items.error ? uiMessage(items.error.message) : items.data ? `${items.data.filter(i => i.isCompleted).length} / ${items.data.length} ${c.progress}` : c.loading}</EvoraText>
      <EvoraButton label={copy.quickAdd} icon="plus" onPress={() => router.push({ pathname: '/list/[id]', params: { id: first.id } })} />
    </> : null}
    <EvoraButton label={c.title} variant="secondary" onPress={() => router.navigate('/(tabs)/shopping')} />
  </EvoraCard>;
}
