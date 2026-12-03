import { authCopy as a } from './copy';
import { safeError } from './errors';

export function formError(error: unknown, signup: boolean) {
  const failure = safeError(error);
  // A post-login /me or storage error is not incorrect credentials.
  if (failure.code === 'profile' || failure.code === 'storage') return { message: failure.message, invalidFields: false };
  if (!signup && failure.status === 401) return { message: a.incorrectCredentials, invalidFields: false };
  if (!signup && failure.status === 429) return { message: a.loginRateLimit, invalidFields: false };
  if (failure.status === 400) return { message: a.invalidFields, invalidFields: true };
  if (failure.status === 403) return { message: a.forbidden, invalidFields: false };
  if (failure.status && failure.status >= 500) return { message: a.serverError, invalidFields: false };
  return { message: failure.message, invalidFields: false };
}
