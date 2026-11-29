/**
 * The arithmetic behind Time management: which day a moment belongs to, the
 * last week of bars, the daily average, and how a time is written ("17m").
 * Pure on purpose, so the screen and the reminder agree and tests can check it.
 */

export type UsageByDay = Record<string, number>;

export const SHOW_DAYS = 7;
/** Days kept on the phone; older ones are dropped when a new one is written. */
export const KEEP_DAYS = 14;
export const LIMIT_OPTIONS = [15, 30, 45, 60, 90, 120] as const;
/** Sleep mode covers this window of the phone's clock: 10 PM up to 7 AM. */
export const SLEEP_FROM_HOUR = 22;
export const SLEEP_TO_HOUR = 7;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026-11-30" for the day this moment falls on, on the phone's clock. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** The last seven days, oldest first, ending with today. */
export function lastDays(now: Date, count: number = SHOW_DAYS): Date[] {
  return Array.from({ length: count }, (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - index)));
}

/** Bar label: "Today" for now, otherwise the weekday ("Tue"). */
export function dayLabel(day: Date, now: Date): string {
  return dayKey(day) === dayKey(now) ? "Today" : WEEKDAYS[day.getDay()] ?? "";
}

/** Adds time to one day, and drops days older than KEEP_DAYS. Never mutates the input. */
export function addUsage(usage: UsageByDay, key: string, ms: number, now: Date): UsageByDay {
  const cutoff = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - KEEP_DAYS));
  const next: UsageByDay = {};
  for (const [day, value] of Object.entries(usage)) {
    if (day >= cutoff && Number.isFinite(value) && value > 0) next[day] = value;
  }
  if (ms > 0) next[key] = (next[key] ?? 0) + ms;
  return next;
}

/** Average time a day over the last week, counting every day of the week (a quiet day is a zero). */
export function dailyAverageMs(usage: UsageByDay, now: Date): number {
  const total = lastDays(now).reduce((sum, day) => sum + (usage[dayKey(day)] ?? 0), 0);
  return Math.round(total / SHOW_DAYS);
}

/** "17m", "1h 5m", "2h", or "<1m" for a few seconds. */
export function formatDuration(ms: number): string {
  if (ms <= 0) return "0m";
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** The label on the Daily limit row: "Off" or "30m". */
export function limitLabel(limitMinutes: number | null): string {
  return limitMinutes ? formatDuration(limitMinutes * 60000) : "Off";
}

export function limitReached(todayMs: number, limitMinutes: number | null): boolean {
  return !!limitMinutes && todayMs >= limitMinutes * 60000;
}

/** True between 10 PM and 7 AM on the phone's clock. */
export function isSleepTime(now: Date): boolean {
  const hour = now.getHours();
  return hour >= SLEEP_FROM_HOUR || hour < SLEEP_TO_HOUR;
}
