import { describe, expect, it } from "@effect/vitest";
import fc from "fast-check";

import {
  addDaysToKey,
  compareDateKeys,
  differenceInDays,
  formatClockTime,
  startOfWeekKey,
  toDateKey,
  weekdayOf,
} from "./dates";

const dateParts = fc.record({
  year: fc.integer({ min: 2000, max: 2035 }),
  month: fc.integer({ min: 1, max: 12 }),
  day: fc.integer({ min: 1, max: 28 }),
});

function keyOf(parts: { year: number; month: number; day: number }): string {
  return toDateKey(new Date(parts.year, parts.month - 1, parts.day));
}

describe("date-key properties", () => {
  it("adds and measures the same number of whole days", () => {
    fc.assert(
      fc.property(dateParts, fc.integer({ min: -400, max: 400 }), (parts, delta) => {
        const key = keyOf(parts);
        const moved = addDaysToKey(key, delta);
        expect(differenceInDays(moved, key)).toBe(delta);
        expect(compareDateKeys(moved, key)).toBe(Math.sign(delta));
      }),
    );
  });

  it("keeps every week seven days long and starting on the requested weekday", () => {
    fc.assert(
      fc.property(dateParts, fc.integer({ min: 0, max: 6 }), (parts, weekStartsOn) => {
        const key = keyOf(parts);
        const start = startOfWeekKey(key, weekStartsOn);
        expect(weekdayOf(start)).toBe(weekStartsOn);
        expect(compareDateKeys(start, key)).toBeLessThanOrEqual(0);
        expect(differenceInDays(key, start)).toBeLessThan(7);
        expect(addDaysToKey(start, 7)).not.toBe(start);
      }),
    );
  });

  it("formats every clock time back to its two-digit HH:mm form", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 59 }),
        (hours, minutes) => {
          const text = formatClockTime(hours, minutes);
          expect(text).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/u);
        },
      ),
    );
  });
});
