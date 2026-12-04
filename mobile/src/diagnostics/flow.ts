type Event = 'runtime.ready' | 'root.mount' | 'root.unmount' | 'runtime.error' | 'runtime.retry' |
  'login.mount' | 'login.unmount' | 'login.submit' | 'login.start' | 'login.http' | 'login.response' | 'login.failure' |
  'restore.start' | 'restore.skip' | 'storage.read' | 'storage.write' | 'me.http' | 'me.response' |
  'refresh.http' | 'refresh.response' | 'auth.state' | 'households.http' | 'households.result' | 'households.selection' |
  'navigation.target' | 'navigation.path' | 'navigation.tabs.ready' |
  'AUTH_SUBMIT_STARTED' | 'AUTH_REQUEST_SENT' | 'AUTH_HTTP_RESULT' | 'SECURE_STORE_STARTED' | 'SECURE_STORE_NATIVE_STARTED' | 'SECURE_STORE_COMPLETED' | 'SECURE_STORE_FAILED' |
  'ME_HTTP_RESULT' | 'AUTH_STATE_AUTHENTICATED' | 'AUTH_STATE_FAILED' | 'HOUSEHOLD_QUERY_STARTED' | 'HOUSEHOLD_QUERY_RESULT' |
  'SHOPPING_QUERY_STARTED' | 'SHOPPING_QUERY_RESULT' | 'NAVIGATION_TARGET' | 'AUTH_SUBMIT_FINISHED' |
  'AUTH_SUBMIT' | 'AUTH_HTTP_STARTED' | 'AUTH_HTTP_COMPLETED' | 'AUTH_HTTP_FAILED' |
  'SECURESTORE_STARTED' | 'SECURESTORE_COMPLETED' | 'SECURESTORE_FAILED' |
  'AUTH_ME_STARTED' | 'AUTH_ME_COMPLETED' | 'AUTH_ME_FAILED' | 'AUTH_STATE_CHANGED' |
  'HOUSEHOLD_STARTED' | 'HOUSEHOLD_COMPLETED' | 'HOUSEHOLD_FAILED' | 'ROUTER_NAVIGATION' | 'AUTH_SUBMIT_SETTLED';
type Details = { status?: number; count?: number; state?: string; target?: string; durationMs?: number; outcome?: 'ok' | 'failed' | 'skipped' | 'network' | 'invalid' };
type Record = { run: string; attempt: string; correlationId: string; event: Event } & Details;
const targets = new Set(['/', '/sign-in', '/sign-up', '/session', '/(tabs)/today', '/today', '/shopping', '/tasks', '/finance', '/more', '/settings', '/household', '/household-setup', '/households', '/invite']);
const states = new Set(['restoring', 'anonymous', 'authenticating', 'authenticated', 'signing-out', 'storage-error', 'storage-read', 'storage-write', 'storage-clear']);
const outcomes = new Set(['ok', 'failed', 'skipped', 'network', 'invalid']);
export function createFlowDiagnostics(enabled: boolean, sink: (record: Record) => void = value => console.info('[EVORA flow]', JSON.stringify(value))) {
  const run = enabled ? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9) : 'production';
  let sequence = 0; let current = run + '-0'; const records: Record[] = [];
  function emit(event: Event, details: Details = {}, attempt = current) {
    if (!enabled) return;
    // Copy only bounded, non-sensitive fields. Never accept arbitrary payload/error objects.
    const safe: Record = { run, attempt, correlationId: attempt, event };
    if (Number.isFinite(details.durationMs) && details.durationMs! >= 0 && details.durationMs! <= 120_000) safe.durationMs = Math.round(details.durationMs!);
    if (Number.isInteger(details.status) && details.status! >= 100 && details.status! <= 599) safe.status = details.status;
    if (Number.isInteger(details.count) && details.count! >= 0 && details.count! <= 100_000) safe.count = details.count;
    if (details.state && states.has(details.state)) safe.state = details.state;
    if (details.target) safe.target = targets.has(details.target) ? details.target : 'other';
    if (details.outcome && outcomes.has(details.outcome)) safe.outcome = details.outcome;
    records.push(safe); if (records.length > 120) records.shift();
    try { sink(safe); } catch { /* Diagnostics must never interrupt authentication. */ }
    // Keep historical events for existing tools while exposing consistent boundaries.
    const aliases: Partial<{ [K in Event]: Event }> = {
      AUTH_SUBMIT_STARTED: 'AUTH_SUBMIT', AUTH_REQUEST_SENT: 'AUTH_HTTP_STARTED',
      SECURE_STORE_STARTED: 'SECURESTORE_STARTED', SECURE_STORE_COMPLETED: 'SECURESTORE_COMPLETED', SECURE_STORE_FAILED: 'SECURESTORE_FAILED',
      'auth.state': 'AUTH_STATE_CHANGED', HOUSEHOLD_QUERY_STARTED: 'HOUSEHOLD_STARTED',
      NAVIGATION_TARGET: 'ROUTER_NAVIGATION', AUTH_SUBMIT_FINISHED: 'AUTH_SUBMIT_SETTLED',
    };
    const alias = aliases[event];
    if (alias) emit(alias, details, attempt);
    if (event === 'HOUSEHOLD_QUERY_RESULT') emit(details.outcome === 'ok' ? 'HOUSEHOLD_COMPLETED' : 'HOUSEHOLD_FAILED', details, attempt);
  }
  emit('runtime.ready');
  return { emit, current: () => current, begin: () => { if (enabled) current = run + '-' + (++sequence) + '-' + Math.random().toString(36).slice(2, 9); return current; }, snapshot: () => records.map(record => ({ ...record })) };
}
export const flow = createFlowDiagnostics(typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test');
