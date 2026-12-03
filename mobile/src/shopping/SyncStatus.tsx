import { useLocale } from '../i18n/runtime';
import { EvoraText } from '../components/ui';
import { SHOPPING_SYNC, type SyncState } from './sync';
import { shoppingCopy as c } from './copy';
export function SyncStatus({ state, stale = false }: { state: SyncState; stale?: boolean }) {
  useLocale();
  return <EvoraText muted variant="caption" accessibilityLiveRegion={stale ? 'polite' : 'none'}>{stale ? c.stale : state === 'updating' ? c.updating : c.syncNote(SHOPPING_SYNC.intervalMs / 1000)}</EvoraText>;
}
