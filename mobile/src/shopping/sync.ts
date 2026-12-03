import { AppState, type AppStateStatus } from 'react-native';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { ShoppingError } from './api';
export const SHOPPING_SYNC = { intervalMs: 10_000, maxBackoffMs: 60_000 };
export type SyncState = 'idle' | 'updating' | 'stale';
type Spec = { keys: readonly QueryKey[]; paused: boolean };
type Lease = { spec: Spec; notify: (state: SyncState) => void };
const keyId = (key: QueryKey) => JSON.stringify(key);
// One timer and AppState listener per QueryClient, regardless of observer count.
export class ShoppingSync {
  private leases = new Set<Lease>(); private timer?: ReturnType<typeof setTimeout>;
  private subscription?: { remove(): void }; private active = true; private running = false;
  private failures = 0; private state: SyncState = 'idle';
  private refreshRequested = false;
  private versions = new Map<string, string>();
  constructor(private client: QueryClient, private config = SHOPPING_SYNC) {
    if (!Number.isFinite(config.intervalMs) || !Number.isFinite(config.maxBackoffMs) || config.intervalMs < 1000 || config.maxBackoffMs < config.intervalMs) throw new Error('Invalid shopping sync interval');
  }
  private keys() { return new Set([...this.leases].filter(l => !l.spec.paused).flatMap(l => l.spec.keys.map(keyId))); }
  private notify(state: SyncState) { this.state = state; for (const l of this.leases) l.notify(state); }
  private cancel(ids: Set<string>) { if (ids.size) void this.client.cancelQueries({ predicate: q => ids.has(keyId(q.queryKey)) }); }
  private stopTimer() { if (this.timer !== undefined) clearTimeout(this.timer); this.timer = undefined; }
  private schedule() {
    this.stopTimer(); if (!this.active || !this.keys().size || this.running) return;
    const delay = Math.min(this.config.maxBackoffMs, this.config.intervalMs * 2 ** Math.min(this.failures, 6));
    this.timer = setTimeout(() => { this.timer = undefined; void this.refresh(); }, delay);
  }
  watch(spec: Spec, notify: Lease['notify']) {
    const lease: Lease = { spec, notify }; this.leases.add(lease);
    if (!this.subscription) {
      this.active = AppState.currentState === null || AppState.currentState === 'active';
      this.subscription = AppState.addEventListener('change', this.onAppState);
    }
    notify(this.state); this.schedule();
    return {
      // Pausing a timer must not cancel the mutation's own invalidate/refetch reads.
      update: (next: Spec) => { lease.spec = next; if (!this.keys().size) this.stopTimer(); else if (!this.timer) this.schedule(); },
      release: () => {
        // A blurred screen can hand the same query to a newly mounting detail.
        // Stop scheduling; do not cancel a read owned by the new observer. Removed
        // household keys remain isolated and Query cancels unobserved signal reads.
        this.leases.delete(lease);
        if (!this.leases.size) { this.stopTimer(); this.subscription?.remove(); this.subscription = undefined; this.failures = 0; this.state = 'idle'; this.refreshRequested = false; this.versions.clear(); }
        else this.schedule();
      },
    };
  }
  private onAppState = (state: AppStateStatus) => {
    const wasActive = this.active; this.active = state === 'active';
    if (!this.active) { this.stopTimer(); this.refreshRequested = false; this.cancel(this.keys()); }
    else if (!wasActive) { this.failures = 0; void this.refresh(); }
  };
  async refresh() {
    if (!this.active || !this.keys().size) return;
    if (this.running) { this.refreshRequested = true; return; }
    this.stopTimer(); this.running = true; const ids = this.keys(); this.notify('updating');
    try {
      const allowed = (q: { queryKey: QueryKey; isActive(): boolean; state: { error: unknown } }) => ids.has(keyId(q.queryKey)) && q.isActive() && !(q.state.error instanceof ShoppingError && [403, 404].includes(q.state.error.status ?? 0));
      // Parent rowversion changes on every item mutation. Poll metadata first,
      // then fetch item pages only for changed parents (or for failed item reads).
      await this.client.refetchQueries({ predicate: q => allowed(q) && q.queryKey[4] !== 'items' }, { cancelRefetch: false });
      if (!this.active || ![...ids].some(id => this.keys().has(id))) { this.notify('idle'); return; }
      const needed = new Set<string>(); const observed = new Map<string, string>(); const updates = new Map<string, number>(); const sharedReads = new Set<string>();
      for (const q of this.client.getQueryCache().getAll()) {
        if (!allowed(q) || !this.keys().has(keyId(q.queryKey)) || q.queryKey[4] !== 'items') continue;
        const version = this.parentVersion(q.queryKey, ids); const id = keyId(q.queryKey);
        if (version) observed.set(id, version);
        updates.set(id, q.state.dataUpdateCount);
        if (q.state.fetchStatus === 'fetching') sharedReads.add(id);
        if (!version || this.versions.get(id) !== version || q.state.error || q.state.data === undefined) needed.add(id);
      }
      await this.client.refetchQueries({ predicate: q => this.active && this.keys().has(keyId(q.queryKey)) && allowed(q) && needed.has(keyId(q.queryKey)) }, { cancelRefetch: false });
      for (const [id, version] of observed) {
        const q = this.client.getQueryCache().getAll().find(q => keyId(q.queryKey) === id);
        // A shared read may have taken its SQL snapshot before this metadata read.
        // Reuse it without overlap, but verify once more next round before caching the version.
        if (this.active && this.keys().has(id) && !sharedReads.has(id) && q && !q.state.error && q.state.data !== undefined && (!needed.has(id) || q.state.dataUpdateCount > (updates.get(id) ?? 0))) this.versions.set(id, version);
      }
      const failed = this.client.getQueryCache().getAll().some(q => ids.has(keyId(q.queryKey)) && q.state.status === 'error');
      this.failures = failed ? this.failures + 1 : 0; this.notify(failed ? 'stale' : 'idle');
    } catch { this.failures++; this.notify('stale'); }
    finally { this.running = false; if (this.refreshRequested && this.active && this.keys().size) { this.refreshRequested = false; void this.refresh(); } else this.schedule(); }
  }
  private parentVersion(key: QueryKey, selected: Set<string>): string | undefined {
    const prefix = key.slice(0, 4); const listId = key[5]; const detailKey = [...prefix, 'detail', listId];
    if (selected.has(keyId(detailKey))) return this.client.getQueryData<{ concurrencyToken: string }>(detailKey)?.concurrencyToken;
    for (const q of this.client.getQueryCache().getAll()) {
      if (!selected.has(keyId(q.queryKey)) || q.queryKey[4] !== 'lists') continue;
      const rows = q.state.data as { pages?: { items: { id: string; concurrencyToken: string }[] }[] } | undefined;
      const match = rows?.pages?.flatMap(p => p.items).find(l => l.id === listId); if (match) return match.concurrencyToken;
    }
    return undefined;
  }
}
const managers = new WeakMap<QueryClient, ShoppingSync>();
export function shoppingSync(client: QueryClient) { let manager = managers.get(client); if (!manager) { manager = new ShoppingSync(client); managers.set(client, manager); } return manager; }
