import { describe, expect, it } from 'vitest';
import { nudgeDue } from './nudges';
import { defaultTimeSettings, type TimeSettings } from './usageMath';

const MIN = 60 * 1000;
const t = (hour: number, minute = 0) => hour * 60 + minute;
// Month 11 is November, 12 is December: at(30, 15) is 30 Nov 2026 at 3 PM.
const at = (day: number, hour: number, minute = 0, month = 11) => new Date(2026, month - 1, day, hour, minute, 0);
const on = (patch: Partial<TimeSettings>): TimeSettings => ({ ...defaultTimeSettings, ...patch });
const none = new Set<string>();

describe('daily limit reminder', () => {
  it('is due once today reaches the limit', () => {
    const due = nudgeDue(at(30, 15), 30 * MIN, on({ limitMinutes: 30 }), none);
    expect(due).toMatchObject({ kind: 'limit', minutes: 30, todayMs: 30 * MIN, key: 'limit-2026-11-30' });
  });

  it('is not due below the limit, or with no limit set', () => {
    expect(nudgeDue(at(30, 15), 29 * MIN, on({ limitMinutes: 30 }), none)).toBeNull();
    expect(nudgeDue(at(30, 15), 500 * MIN, on({ limitMinutes: null }), none)).toBeNull();
  });

  it('does not show again the same day once it has been shown', () => {
    const shown = new Set(['limit-2026-11-30']);
    expect(nudgeDue(at(30, 16), 40 * MIN, on({ limitMinutes: 30 }), shown)).toBeNull();
  });

  it('is due again the next day when the limit is reached again', () => {
    const shown = new Set(['limit-2026-11-30']);
    expect(nudgeDue(at(1, 16, 0, 12), 40 * MIN, on({ limitMinutes: 30 }), shown)).toMatchObject({
      kind: 'limit',
      key: 'limit-2026-12-01',
    });
  });
});

describe('sleep mode reminder', () => {
  const sleep = on({ sleepMode: true, sleepFrom: t(22), sleepTo: t(7) });

  it('is due when the app is open inside the window, before and after midnight', () => {
    expect(nudgeDue(at(30, 23, 20), 0, sleep, none)).toMatchObject({ kind: 'sleep', from: t(22), to: t(7), key: 'sleep-2026-11-30' });
    expect(nudgeDue(at(1, 2, 0, 12), 0, sleep, none)).toMatchObject({ kind: 'sleep', key: 'sleep-2026-11-30' });
  });

  it('is not due outside the window, or when sleep mode is off', () => {
    expect(nudgeDue(at(30, 21, 59), 0, sleep, none)).toBeNull();
    expect(nudgeDue(at(30, 12), 0, sleep, none)).toBeNull();
    expect(nudgeDue(at(30, 23), 0, on({ sleepMode: false, sleepFrom: t(22), sleepTo: t(7) }), none)).toBeNull();
  });

  it('shows once per night, even if the app is opened again after midnight', () => {
    const shown = new Set(['sleep-2026-11-30']);
    expect(nudgeDue(at(1, 1, 0, 12), 0, sleep, shown)).toBeNull();
  });

  it('follows the start and end the user picked, down to the half hour', () => {
    const picked = on({ sleepMode: true, sleepFrom: t(13, 30), sleepTo: t(15) });
    expect(nudgeDue(at(30, 13, 45), 0, picked, none)).toMatchObject({ kind: 'sleep', from: t(13, 30), to: t(15) });
    expect(nudgeDue(at(30, 13, 0), 0, picked, none)).toBeNull();
    expect(nudgeDue(at(30, 23), 0, picked, none)).toBeNull();
  });

  it('both can be due at once, and the limit comes first', () => {
    const both = on({ limitMinutes: 15, sleepMode: true, sleepFrom: t(22), sleepTo: t(7) });
    expect(nudgeDue(at(30, 23), 20 * MIN, both, none)).toMatchObject({ kind: 'limit' });
    expect(nudgeDue(at(30, 23), 20 * MIN, both, new Set(['limit-2026-11-30']))).toMatchObject({ kind: 'sleep' });
  });
});
