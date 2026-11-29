/**
 * Counts the time Apnajoda is open on this phone, one total per day, and
 * keeps the Time management settings. Everything stays on the device: it is
 * how long this phone had the app in front, not a server record.
 */
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { DEFAULT_SLEEP_FROM, DEFAULT_SLEEP_TO, addUsage, dayKey, defaultTimeSettings, type TimeSettings, type UsageByDay } from "./usageMath";

const USAGE_KEY = "@apnajoda/usage/v1";
const SETTINGS_KEY = "@apnajoda/time-settings/v2";
/** The first build's key. Its sleep times were whole hours, so only the limit and sleep on/off carry over. */
const OLD_SETTINGS_KEY = "@apnajoda/time-settings/v1";
/** Written this often while the app is open, so a crash loses at most a minute. */
const TICK_MS = 60 * 1000;

// Every read and write goes through one line, so a day's total is never
// lost when two saves overlap.
let tail: Promise<unknown> = Promise.resolve();
function queue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.catch(() => undefined);
  return run;
}

function cleanUsage(raw: unknown): UsageByDay {
  if (!raw || typeof raw !== "object") return {};
  const out: UsageByDay = {};
  for (const [day, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) out[day] = value;
  }
  return out;
}

async function readUsageNow(): Promise<UsageByDay> {
  try {
    const raw = await AsyncStorage.getItem(USAGE_KEY);
    return raw ? cleanUsage(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

/** Every day we have, for the chart and the average. */
export function readUsage(): Promise<UsageByDay> {
  return queue(readUsageNow);
}

function recordUsage(ms: number, now: Date): Promise<UsageByDay> {
  return queue(async () => {
    const next = addUsage(await readUsageNow(), dayKey(now), ms, now);
    try {
      await AsyncStorage.setItem(USAGE_KEY, JSON.stringify(next));
    } catch {
      // Not saved this time; the next minute tries again.
    }
    return next;
  });
}

/** A time of day in minutes from midnight, or the fallback when it is not one. */
function validMinute(value: unknown, fallback: number): number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < 1440 ? (value as number) : fallback;
}

function parseSettings(parsed: Partial<TimeSettings>): TimeSettings {
  const limit = Number(parsed.limitMinutes);
  const from = validMinute(parsed.sleepFrom, DEFAULT_SLEEP_FROM);
  const to = validMinute(parsed.sleepTo, DEFAULT_SLEEP_TO);
  return {
    limitMinutes: Number.isFinite(limit) && limit > 0 ? limit : null,
    sleepMode: parsed.sleepMode === true,
    // The same time at both ends would mean no window at all; fall back to the default.
    sleepFrom: from === to ? DEFAULT_SLEEP_FROM : from,
    sleepTo: from === to ? DEFAULT_SLEEP_TO : to,
  };
}

export async function loadTimeSettings(): Promise<TimeSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (raw) return parseSettings(JSON.parse(raw) as Partial<TimeSettings>);
    const old = await AsyncStorage.getItem(OLD_SETTINGS_KEY);
    if (old) {
      const parsed = JSON.parse(old) as Partial<TimeSettings>;
      return parseSettings({ limitMinutes: parsed.limitMinutes, sleepMode: parsed.sleepMode });
    }
    return defaultTimeSettings;
  } catch {
    return defaultTimeSettings;
  }
}

const settingsListeners = new Set<() => void>();

/** Called whenever the settings change, so the reminder picks them up at once. */
export function onTimeSettingsChange(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

export async function saveTimeSettings(next: TimeSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Keep the new choice on screen; it is saved the next time it changes.
  }
  settingsListeners.forEach((listener) => listener());
}

let recheckNow: (() => void) | null = null;

/** Looks at the time again right now, e.g. once the member has signed in. */
export function checkUsageNow(): void {
  recheckNow?.();
}

function inFront(): boolean {
  if (Platform.OS === "web" && typeof document !== "undefined") return document.visibilityState === "visible";
  return AppState.currentState === "active";
}

/**
 * Starts counting while the app is in front. `onCheck` gets today's total
 * each minute and each time the app comes back, so the reminder can decide.
 * Returns a stop function for when the host goes away.
 */
export function startUsageTracking(onCheck: (todayMs: number, now: Date) => void): () => void {
  // On the phone, this runs only while the app is open, so counting starts now.
  // (AppState can report nothing yet at launch, which would stop the count.)
  let since: number | null = Platform.OS !== "web" || inFront() ? Date.now() : null;
  let live = true;

  const commit = async (): Promise<void> => {
    const now = new Date();
    const stamp = now.getTime();
    let ms = 0;
    if (since !== null) {
      ms = stamp - since;
      since = stamp;
    }
    const usage = await recordUsage(ms, now);
    if (live) onCheck(usage[dayKey(now)] ?? 0, now);
  };

  const onChange = () => {
    if (inFront()) {
      if (since === null) since = Date.now();
      void commit();
    } else {
      void commit();
      since = null;
    }
  };

  const timer = setInterval(() => {
    if (since !== null) void commit();
  }, TICK_MS);

  let sub: { remove: () => void } | null = null;
  let webListener: (() => void) | null = null;
  if (Platform.OS === "web" && typeof document !== "undefined") {
    webListener = onChange;
    document.addEventListener("visibilitychange", onChange);
  } else {
    sub = AppState.addEventListener("change", onChange);
  }

  // Today's total as the app opens, so a limit reached earlier shows at once.
  void commit();
  recheckNow = () => void commit();

  return () => {
    live = false;
    recheckNow = null;
    clearInterval(timer);
    sub?.remove();
    if (webListener) document.removeEventListener("visibilitychange", webListener);
    if (since !== null) void recordUsage(Date.now() - since, new Date());
    since = null;
  };
}
