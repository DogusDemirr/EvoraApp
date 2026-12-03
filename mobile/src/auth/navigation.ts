import { peekInvitation } from '../households/invitation';
// Household loading has its own boundary; it never changes the authentication state.
export const getAuthenticatedDestination = () => peekInvitation() ? '/invite' as const : '/(tabs)/today' as const;
