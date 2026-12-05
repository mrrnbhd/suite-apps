import { describe, expect, it } from "@effect/vitest";
import fc from "fast-check";

import { addDaysToKey, compareDateKeys, differenceInDays, toDateKey, weekdayOf } from "../dates";
import { decodeSync, type Recurrence, type Task, taskSchema } from "../schema";
import { occurrencesBetween } from "./recurrence";

const dateParts = fc.record({
  year: fc.integer({ min: 2020, max: 2030 }),
  month: fc.integer({ min: 1, max: 12 }),
  day: fc.integer({ min: 1, max: 28 }),
});

function keyOf(parts: { year: number; month: number; day: number }): string {
  return toDateKey(new Date(parts.year, parts.month - 1, parts.day));
}

function recurring(anchor: string, recurrence: Recurrence): Task {
  return decodeSync(taskSchema, {
    id: "task_recurring",
    title: "Recurring",
    status: "planned",
    scheduledFor: anchor,
    recurrence,
    createdAt: "2026-01-05T09:00:00.000Z",
    updatedAt: "2026-01-05T09:00:00.000Z",
  });
}

function isSortedUnique(values: readonly string[]): boolean {
  return values.every((value, index) => {
    const previous = values[index - 1];
    return previous === undefined || compareDateKeys(previous, value) < 0;
  });
}

describe("recurrence properties", () => {
  it("daily occurrences stay on the anchor's interval inside the requested range", () => {
    fc.assert(
      fc.property(
        dateParts,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 14 }),
        fc.integer({ min: 0, max: 60 }),
        (parts, interval, startOffset, span) => {
          const anchor = keyOf(parts);
          const start = addDaysToKey(anchor, startOffset);
          const end = addDaysToKey(start, span);
          const task = recurring(anchor, {
            frequency: "daily",
            interval,
            weekdays: [],
            until: null,
          });

          const occurrences = occurrencesBetween(task, start, end);
          const expected: string[] = [];
          let cursor = start;
          while (compareDateKeys(cursor, end) <= 0) {
            const offset = differenceInDays(cursor, anchor);
            if (offset >= 0 && offset % interval === 0) expected.push(cursor);
            cursor = addDaysToKey(cursor, 1);
          }

          expect(occurrences).toEqual(expected);
          expect(isSortedUnique(occurrences)).toBe(true);
        },
      ),
    );
  });

  it("weekly occurrences use only the requested weekdays and interval", () => {
    fc.assert(
      fc.property(
        dateParts,
        fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { maxLength: 4 }),
        fc.integer({ min: 0, max: 28 }),
        (parts, weekdays, span) => {
          const anchor = keyOf(parts);
          const task = recurring(anchor, {
            frequency: "weekly",
            interval: 1,
            weekdays,
            until: null,
          });

          const occurrences = occurrencesBetween(task, anchor, addDaysToKey(anchor, span));
          expect(isSortedUnique(occurrences)).toBe(true);
          const anchorWeekday = weekdayOf(anchor);
          for (const occurrence of occurrences) {
            const weekday = weekdayOf(occurrence);
            if (weekdays.length === 0) expect(weekday).toBe(anchorWeekday);
            else expect(weekdays).toContain(weekday);
          }

          const expected: string[] = [];
          let cursor = anchor;
          const end = addDaysToKey(anchor, span);
          while (compareDateKeys(cursor, end) <= 0) {
            const matches =
              weekdays.length === 0
                ? weekdayOf(cursor) === anchorWeekday
                : weekdays.includes(weekdayOf(cursor));
            if (matches) expected.push(cursor);
            cursor = addDaysToKey(cursor, 1);
          }
          expect(occurrences).toEqual(expected);
        },
      ),
    );
  });

  it("never projects past an until date", () => {
    fc.assert(
      fc.property(
        dateParts,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 14 }),
        fc.integer({ min: 0, max: 28 }),
        (parts, interval, untilOffset, span) => {
          const anchor = keyOf(parts);
          const until = addDaysToKey(anchor, untilOffset);
          const end = addDaysToKey(anchor, untilOffset + span);
          const task = recurring(anchor, {
            frequency: "daily",
            interval,
            weekdays: [],
            until,
          });

          for (const occurrence of occurrencesBetween(task, anchor, end)) {
            expect(compareDateKeys(occurrence, until)).toBeLessThanOrEqual(0);
          }
        },
      ),
    );
  });
});
