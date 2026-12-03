import { copy, type Messages } from '../i18n';

export type GreetingPeriod = 'morning' | 'day' | 'evening' | 'night';
export function getGreetingPeriod(now: Date): GreetingPeriod {
  const hour = now.getHours(); // Device local time, including its current timezone/DST.
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'day';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

export function getGreetingName(displayName?: string | null): string {
  if (typeof displayName !== 'string') return '';
  // Plain text only; preserve spelling/case and Turkish characters. No email/demo fallback.
  return displayName.normalize('NFC').replace(/\p{Cf}/gu, '').replace(/\p{Cc}/gu, ' ').trim().split(/\s+/u)[0] ?? '';
}

const periodKeys = { morning: 'greetingMorning', day: 'greetingDay', evening: 'greetingEvening', night: 'greetingNight' } as const;
export function formatGreeting(period: GreetingPeriod, displayName?: string | null, messages: Messages = copy): string {
  const name = getGreetingName(displayName);
  if (!name) return messages.greetingNeutral;
  return messages.greetingNamed.replace('{salutation}', () => messages[periodKeys[period]]).replace('{name}', () => name);
}
export const getGreeting = (now: Date, displayName?: string | null) => formatGreeting(getGreetingPeriod(now), displayName);

// One foreground timer, exact period boundaries, capped at one minute to detect
// manual clock/timezone changes without another native dependency or repeated renders.
export function getGreetingUpdateDelay(now: Date): number {
  const next = new Date(now.getTime());
  const hour = [5, 11, 18, 22].find(value => value > now.getHours());
  if (hour === undefined) next.setDate(next.getDate() + 1);
  next.setHours(hour ?? 5, 0, 0, 0);
  return Math.max(1, Math.min(60_000, next.getTime() - now.getTime()));
}
