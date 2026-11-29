import { describe, expect, it } from 'vitest';
import {
  KEEP_DAYS,
  SLEEP_TIME_OPTIONS,
  addUsage,
  clockLabel,
  dailyAverageMs,
  dayKey,
  dayLabel,
  formatDuration,
  inSleepWindow,
  lastDays,
  limitLabel,
  limitReached,
  sleepEndsAt,
  sleepNightKey,
  sleepWindowLabel,
  timeLabel,
} from './usageMath';

const MIN = 60 * 1000;
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0);
const t = (hour: number, minute = 0) => hour * 60 + minute;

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

describe('daily limit', () => {
  it('shows Off when there is no limit, and the time when there is one', () => {
    expect(limitLabel(null)).toBe('Off');
    expect(limitLabel(30)).toBe('30m');
    expect(limitLabel(120)).toBe('2h');
  });

  it('is reached exactly at its minute, and never without a limit', () => {
    expect(limitReached(29 * MIN, 30)).toBe(false);
    expect(limitReached(30 * MIN, 30)).toBe(true);
    expect(limitReached(999 * MIN, null)).toBe(false);
  });
});

describe('time and clock labels', () => {
  it('writes a time of day the way a phone shows it', () => {
    expect(timeLabel(t(0))).toBe('12 AM');
    expect(timeLabel(t(7))).toBe('7 AM');
    expect(timeLabel(t(12))).toBe('12 PM');
    expect(timeLabel(t(13, 30))).toBe('1:30 PM');
    expect(timeLabel(t(22))).toBe('10 PM');
    expect(timeLabel(t(23, 30))).toBe('11:30 PM');
  });

  it('writes the clock with minutes', () => {
    expect(clockLabel(at(2026, 11, 30, 23, 20))).toBe('11:20 PM');
    expect(clockLabel(at(2026, 11, 30, 0, 5))).toBe('12:05 AM');
  });

  it('writes the sleep window as a range', () => {
    expect(sleepWindowLabel(t(22), t(7))).toBe('10 PM to 7 AM');
    expect(sleepWindowLabel(t(1, 30), t(6))).toBe('1:30 AM to 6 AM');
  });

  it('offers every half hour of the day to pick from', () => {
    expect(SLEEP_TIME_OPTIONS).toHaveLength(48);
    expect(SLEEP_TIME_OPTIONS[0]).toBe(0);
    expect(SLEEP_TIME_OPTIONS[47]).toBe(t(23, 30));
    expect(SLEEP_TIME_OPTIONS.every((minute) => minute % 30 === 0)).toBe(true);
  });
});

describe('sleep window', () => {
  it('runs over midnight from 10 PM to 7 AM: in from 10 PM, out at 7 AM', () => {
    expect(inSleepWindow(t(21, 59), t(22), t(7))).toBe(false);
    expect(inSleepWindow(t(22), t(22), t(7))).toBe(true);
    expect(inSleepWindow(t(23, 30), t(22), t(7))).toBe(true);
    expect(inSleepWindow(t(0), t(22), t(7))).toBe(true);
    expect(inSleepWindow(t(6, 59), t(22), t(7))).toBe(true);
    expect(inSleepWindow(t(7), t(22), t(7))).toBe(false);
  });

  it('works within one day too, such as 1:30 AM to 6 AM', () => {
    expect(inSleepWindow(t(1), t(1, 30), t(6))).toBe(false);
    expect(inSleepWindow(t(1, 30), t(1, 30), t(6))).toBe(true);
    expect(inSleepWindow(t(5, 30), t(1, 30), t(6))).toBe(true);
    expect(inSleepWindow(t(6), t(1, 30), t(6))).toBe(false);
  });

  it('is empty when the start and the end are the same time', () => {
    for (const minute of SLEEP_TIME_OPTIONS) expect(inSleepWindow(minute, t(8), t(8))).toBe(false);
  });

  it('ends at the next time the end comes round', () => {
    expect(sleepEndsAt(at(2026, 11, 30, 23, 20), t(7))).toEqual(at(2026, 12, 1, 7, 0));
    expect(sleepEndsAt(at(2026, 12, 1, 2, 0), t(7))).toEqual(at(2026, 12, 1, 7, 0));
  });

  it('keys one night by the evening it began, even after midnight', () => {
    expect(sleepNightKey(at(2026, 11, 30, 23), t(22), t(7))).toBe('2026-11-30');
    expect(sleepNightKey(at(2026, 12, 1, 2), t(22), t(7))).toBe('2026-11-30');
    expect(sleepNightKey(at(2026, 12, 1, 8), t(22), t(7))).toBe('2026-12-01');
  });
});
