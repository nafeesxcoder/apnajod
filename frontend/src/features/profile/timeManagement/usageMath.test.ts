import { describe, expect, it } from 'vitest';
import {
  KEEP_DAYS,
  addUsage,
  dailyAverageMs,
  dayKey,
  dayLabel,
  formatDuration,
  isSleepTime,
  lastDays,
  limitLabel,
  limitReached,
} from './usageMath';

const MIN = 60 * 1000;
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0, 0);

describe('dayKey and the last week', () => {
  it('names a day by its local date', () => {
    expect(dayKey(at(2026, 11, 30, 23))).toBe('2026-11-30');
    expect(dayKey(at(2026, 1, 5, 0))).toBe('2026-01-05');
  });

  it('gives seven days, oldest first, ending today, across a month boundary', () => {
    const days = lastDays(at(2026, 12, 2)).map(dayKey);
    expect(days).toEqual([
      '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02',
    ]);
  });

  it('labels today as Today and other days by weekday', () => {
    const now = at(2026, 11, 30); // a Monday
    expect(dayLabel(now, now)).toBe('Today');
    expect(dayLabel(at(2026, 11, 29), now)).toBe('Sun');
    expect(dayLabel(at(2026, 11, 24), now)).toBe('Tue');
  });
});

describe('addUsage', () => {
  const now = at(2026, 11, 30);

  it('adds time to one day without changing the input', () => {
    const before = { '2026-11-30': 5 * MIN };
    const after = addUsage(before, '2026-11-30', 2 * MIN, now);
    expect(after['2026-11-30']).toBe(7 * MIN);
    expect(before['2026-11-30']).toBe(5 * MIN);
  });

  it('drops days older than the kept window and keeps the rest', () => {
    const oldDay = dayKey(new Date(2026, 10, 30 - KEEP_DAYS - 1));
    const edge = dayKey(new Date(2026, 10, 30 - KEEP_DAYS + 1));
    const after = addUsage({ [oldDay]: MIN, [edge]: MIN }, '2026-11-30', MIN, now);
    expect(after[oldDay]).toBeUndefined();
    expect(after[edge]).toBe(MIN);
  });

  it('ignores a zero or negative amount', () => {
    expect(addUsage({}, '2026-11-30', 0, now)).toEqual({});
    expect(addUsage({}, '2026-11-30', -5, now)).toEqual({});
  });
});

describe('dailyAverageMs', () => {
  const now = at(2026, 11, 30);

  it('divides the last week by seven, so a quiet day counts as zero', () => {
    const usage = { '2026-11-30': 14 * MIN, '2026-11-24': 7 * MIN };
    expect(dailyAverageMs(usage, now)).toBe(3 * MIN);
  });

  it('ignores anything older than the last seven days', () => {
    expect(dailyAverageMs({ '2026-11-01': 70 * MIN }, now)).toBe(0);
  });
});

describe('formatDuration', () => {
  it('writes minutes, hours and the rest', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(20 * 1000)).toBe('<1m');
    expect(formatDuration(17 * MIN)).toBe('17m');
    expect(formatDuration(60 * MIN)).toBe('1h');
    expect(formatDuration(65 * MIN)).toBe('1h 5m');
  });
});

describe('limits and sleep', () => {
  it('shows Off when there is no limit, and the minutes when there is one', () => {
    expect(limitLabel(null)).toBe('Off');
    expect(limitLabel(30)).toBe('30m');
    expect(limitLabel(120)).toBe('2h');
  });

  it('reaches the limit exactly at its minute, never without one', () => {
    expect(limitReached(29 * MIN, 30)).toBe(false);
    expect(limitReached(30 * MIN, 30)).toBe(true);
    expect(limitReached(999 * MIN, null)).toBe(false);
  });

  it('counts 10 PM to 7 AM as sleep time', () => {
    expect(isSleepTime(at(2026, 11, 30, 22))).toBe(true);
    expect(isSleepTime(at(2026, 11, 30, 2))).toBe(true);
    expect(isSleepTime(at(2026, 11, 30, 6))).toBe(true);
    expect(isSleepTime(at(2026, 11, 30, 7))).toBe(false);
    expect(isSleepTime(at(2026, 11, 30, 21))).toBe(false);
  });
});
