// Raw invitation tokens never enter Zustand, React Query, router params or device storage.
let pending: { token: string; expires: number } | null = null;
// Subscribers receive only revision metadata, never a token or link.
let snapshot = { revision: 0, intent: 0 };
const initialSnapshot = snapshot;
const listeners = new Set<() => void>();
function publish(newIntent: boolean) {
  snapshot = { revision: snapshot.revision + 1, intent: snapshot.intent + (newIntent ? 1 : 0) };
  for (const listener of listeners) listener();
}
export const subscribeInvitation = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const invitationSnapshot = () => snapshot;
export const invitationServerSnapshot = () => initialSnapshot;
export const validInvitation = (value: string) => /^[A-Za-z0-9_-]{86}$/.test(value);
export function invitationToken(value: string): string | null {
  const trimmed = value.trim();
  if (validInvitation(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'evora:' || url.hostname !== 'invite' || url.pathname !== '' || url.search) return null;
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    return token && validInvitation(token) ? token : null;
  } catch { return null; }
}
export const invitationLink = (token: string) => 'evora://invite#token=' + token;
export function holdInvitation(value: string) { const token = invitationToken(value); pending = token ? { token, expires: Date.now() + 15 * 60_000 } : null; publish(true); return !!pending; }
export function peekInvitation() { if (pending && pending.expires <= Date.now()) pending = null; return pending?.token ?? null; }
export function clearInvitation() { pending = null; publish(false); }
export function redirectInvitationPath(path: string) {
  // Strip even malformed invite payloads before Expo Router can put them into navigation history.
  if (/^evora:\/\/invite(?:[/?#]|$)/i.test(path) || /^\/?invite(?:[/?#]|$)/i.test(path)) {
    holdInvitation(path.startsWith('evora:') ? path : 'evora://' + path.replace(/^\//, ''));
    return '/invite';
  }
  return path;
}
