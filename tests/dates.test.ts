import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { addMonths, daysBetween, daysInMonth, isIsoDate, todayLocal } from '../src/engine/dates';

describe('date helpers', () => {
  it('validates real calendar dates', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('2026-00-10')).toBe(false);
    expect(isIsoDate('26-01-01')).toBe(false);
    expect(isIsoDate(20260101)).toBe(false);
  });

  it('adds months with end-of-month clamping', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('counts days across month, year and leap boundaries', () => {
    expect(daysBetween('2026-12-28', '2027-01-27')).toBe(30);
    expect(daysBetween('2027-12-31', '2028-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-12-28', '2026-12-27')).toBe(-1);
  });

  it('formats a local date', () => {
    expect(todayLocal(new Date(2026, 11, 28))).toBe('2026-12-28');
  });

  it('property: addMonths never produces an invalid date and always moves forward', () => {
    const validDate = fc.integer({ min: 2000, max: 2090 }).chain((y) =>
      fc.integer({ min: 1, max: 12 }).chain((m) => fc.integer({ min: 1, max: daysInMonth(y, m) }).map((d) => ({ y, m, d }))),
    );
    fc.assert(
      fc.property(validDate, fc.integer({ min: 1, max: 600 }), ({ y, m, d }, n) => {
        const iso = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        return isIsoDate(addMonths(iso, n)) && daysBetween(iso, addMonths(iso, n)) > 0;
      }),
    );
  });
});
