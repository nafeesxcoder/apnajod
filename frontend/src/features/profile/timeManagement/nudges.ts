/**
 * Decides which Time management reminder is due right now, if any. Each one
 * shows at most once per day (per sleep night) while the app is open: `shown`
 * holds the keys already shown in this run of the app.
 */
import { dayKey, inSleepWindow, limitReached, minuteOfDay, sleepNightKey, type TimeSettings } from "./usageMath";

export type Nudge =
  | { kind: "limit"; key: string; minutes: number; todayMs: number }
  | { kind: "sleep"; key: string; from: number; to: number; now: Date };

export function nudgeDue(now: Date, todayMs: number, settings: TimeSettings, shown: ReadonlySet<string>): Nudge | null {
  if (settings.limitMinutes && limitReached(todayMs, settings.limitMinutes)) {
    const key = `limit-${dayKey(now)}`;
    if (!shown.has(key)) return { kind: "limit", key, minutes: settings.limitMinutes, todayMs };
  }
  if (settings.sleepMode && inSleepWindow(minuteOfDay(now), settings.sleepFrom, settings.sleepTo)) {
    const key = `sleep-${sleepNightKey(now, settings.sleepFrom, settings.sleepTo)}`;
    if (!shown.has(key)) return { kind: "sleep", key, from: settings.sleepFrom, to: settings.sleepTo, now };
  }
  return null;
}
