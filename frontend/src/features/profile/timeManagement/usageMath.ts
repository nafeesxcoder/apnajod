/**
 * The arithmetic behind Time management: which day a moment belongs to, the
 * last week of bars, the daily average, how a time is written ("17m"), and
 * the sleep window ("10 PM to 7 AM"). Pure on purpose, so the screen and the
 * reminders agree and tests can check them.
 */

export type UsageByDay = Record<string, number>;

export type TimeSettings = {
  /** Minutes a day before the reminder, or null for Off. */
  limitMinutes: number | null;
  /** Reminds you to rest when you open the app inside the sleep window. */
  sleepMode: boolean;
  /** The sleep window starts at this time of day, in minutes from midnight (0-1439). */
  sleepFrom: number;
  /** ... and ends at this time of day, the next morning when it is earlier than the start. */
  sleepTo: number;
};

export const SHOW_DAYS = 7;
/** Days kept on the phone; older ones are dropped when a new one is written. */
export const KEEP_DAYS = 14;
export const LIMIT_OPTIONS = [15, 30, 45, 60, 90, 120] as const;
/** Sleep times can be picked every half hour. */
export const SLEEP_STEP_MIN = 30;
/** Every choice for a sleep time, from 12 AM to 11:30 PM. */
export const SLEEP_TIME_OPTIONS: number[] = Array.from({ length: (24 * 60) / SLEEP_STEP_MIN }, (_, i) => i * SLEEP_STEP_MIN);
/** The default sleep window: 10 PM to 7 AM. */
export const DEFAULT_SLEEP_FROM = 22 * 60;
export const DEFAULT_SLEEP_TO = 7 * 60;

export const defaultTimeSettings: TimeSettings = {
  limitMinutes: null,
  sleepMode: false,
  sleepFrom: DEFAULT_SLEEP_FROM,
  sleepTo: DEFAULT_SLEEP_TO,
};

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

/** Minutes from midnight on the phone's clock, for a moment. */
export function minuteOfDay(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

/** "10 PM", "10:30 PM", "12 AM" for a time of day in minutes (0-1439). */
export function timeLabel(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  const hour = Math.floor(m / 60);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? "AM" : "PM";
  const mins = m % 60;
  return mins === 0 ? `${twelve} ${suffix}` : `${twelve}:${String(mins).padStart(2, "0")} ${suffix}`;
}

/** "11:20 PM" for a moment on the phone's clock. */
export function clockLabel(now: Date): string {
  const hour = now.getHours();
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${String(now.getMinutes()).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** "10 PM to 7 AM": the sleep window, for a row or a sentence. */
export function sleepWindowLabel(from: number, to: number): string {
  return `${timeLabel(from)} to ${timeLabel(to)}`;
}

/**
 * Is this time inside the sleep window? It runs from `from`, up to but not
 * including `to`. When `from` is later than `to` it runs over midnight (10 PM
 * to 7 AM). The same time for both means no window at all.
 */
export function inSleepWindow(minute: number, from: number, to: number): boolean {
  if (from === to) return false;
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}

/** The next time the window ends, counted from now (today if it is still ahead, else tomorrow). */
export function sleepEndsAt(now: Date, to: number): Date {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(to / 60), to % 60, 0, 0);
  if (end.getTime() <= now.getTime()) end.setDate(end.getDate() + 1);
  return end;
}

/**
 * The day a sleep window began, as a key. A window that runs past midnight
 * started the evening before when we are in its early-morning part.
 */
export function sleepNightKey(now: Date, from: number, to: number): string {
  const overMidnight = from > to;
  if (overMidnight && minuteOfDay(now) < to) {
    return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  }
  return dayKey(now);
}
