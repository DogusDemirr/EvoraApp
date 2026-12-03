import { AuthError } from './errors';
import { flow } from '../diagnostics/flow';
export const STORAGE_DEADLINE_MS = 8_000;
// Native SecureStore promises cannot be cancelled. Bound the waiter, never the
// underlying serialized queue: a late write must finish before a queued clear.
export async function storageDeadline<T>(stage: 'storage-read' | 'storage-write' | 'storage-clear', operation: Promise<T>, attempt: string): Promise<T> {
  const start = Date.now(); let timer: ReturnType<typeof setTimeout> | undefined;
  flow.emit('SECURE_STORE_STARTED', { state: stage }, attempt);
  try {
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new AuthError('storage', 'Güvenli depolama işlemi zaman aşımına uğradı. Oturum açılmadı; güvenli depolama tekrar doğrulanmalı.')), STORAGE_DEADLINE_MS); });
    const result = await Promise.race([operation, deadline]);
    flow.emit('SECURE_STORE_COMPLETED', { state: stage, durationMs: Date.now() - start, outcome: 'ok' }, attempt); return result;
  } catch (error) { flow.emit('SECURE_STORE_FAILED', { state: stage, durationMs: Date.now() - start, outcome: 'failed' }, attempt); throw error; }
  finally { if (timer !== undefined) clearTimeout(timer); }
}
