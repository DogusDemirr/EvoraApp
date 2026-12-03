import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import type { TokenStorage } from './types';
const key = 'evora.auth.refresh.v1';
const options = { keychainService: 'team.unbuilt.evora.auth', keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY, requireAuthentication: false };
const savedSchema = z.object({ version: z.literal(1), apiOrigin: z.string().url(), refreshToken: z.string().regex(/^[A-Za-z0-9_-]{86}$/) });
export const secureTokens: TokenStorage = {
  async read() {
    const value = await SecureStore.getItemAsync(key, options); if (!value) return null;
    let decoded: unknown;
    try { decoded = JSON.parse(value); } catch { await secureTokens.clear(); return null; }
    const result = savedSchema.safeParse(decoded); if (result.success) return result.data;
    await secureTokens.clear(); return null;
  },
  async write(value) { await SecureStore.setItemAsync(key, JSON.stringify(value), options); },
  async clear() { try { await SecureStore.deleteItemAsync(key, options); } catch { await SecureStore.setItemAsync(key, '{"signedOut":true}', options); } },
};
