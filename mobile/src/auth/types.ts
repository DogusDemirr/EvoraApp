import { z } from 'zod';
export const profileSchema = z.object({ id: z.uuid(), email: z.email(), displayName: z.string().min(2).max(100) });
export type UserProfile = z.infer<typeof profileSchema>;
export const pairSchema = z.object({ accessToken: z.string().min(1), refreshToken: z.string().regex(/^[A-Za-z0-9_-]{86}$/), accessTokenExpiresAt: z.iso.datetime({ offset: true }), user: profileSchema });
export type TokenPair = z.infer<typeof pairSchema>;
export type Credentials = { email: string; password: string };
export type Registration = Credentials & { displayName: string };
export type AuthState = { status: 'restoring' | 'anonymous' | 'authenticating' | 'authenticated' | 'signing-out' | 'storage-error'; user: UserProfile | null; message: string | null; entry?: 'sign-in' };
export type SavedSession = { version: 1; apiOrigin: string; refreshToken: string };
export interface TokenStorage { read(): Promise<SavedSession | null>; write(value: SavedSession): Promise<void>; clear(): Promise<void> }
export interface AuthApi { origin(): string; register(value: Registration): Promise<UserProfile>; login(value: Credentials): Promise<TokenPair>; refresh(token: string): Promise<TokenPair>; logout(token: string): Promise<void>; me(access: string): Promise<UserProfile> }
