import { redirectInvitationPath } from '../households/invitation';
export function redirectSystemPath({ path }: { path: string; initial: boolean }) { return redirectInvitationPath(path); }
