import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";

import {
  calendarEventSchema,
  decodeSync,
  settingsSchema,
  taskSchema,
} from "./schema";

function rejects<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: unknown,
): boolean {
  return Result.isFailure(Schema.decodeUnknownResult(schema)(value));
}

describe("schema", () => {
  it("should fill task defaults", () => {
    const task = decodeSync(taskSchema, {
      id: "task_1",
      title: "Write the plan",
      createdAt: "2026-01-05T09:00:00.000Z",
      updatedAt: "2026-01-05T09:00:00.000Z",
    });

    expect(task.status).toBe("inbox");
    expect(task.projectId).toBeNull();
    expect(task.scheduledFor).toBeNull();
    expect(task.tagIds).toEqual([]);
    expect(task.checklist).toEqual([]);
    expect(task.recurrenceCompletions).toEqual([]);
  });

  it("should reject a malformed date key", () => {
    expect(
      rejects(taskSchema, {
        id: "task_1",
        title: "Bad date",
        scheduledFor: "05/01/2026",
        createdAt: "2026-01-05T09:00:00.000Z",
        updatedAt: "2026-01-05T09:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("should default settings to a five-hour workday", () => {
    const settings = decodeSync(settingsSchema, {});
    expect(settings.dailyCapacityMinutes).toBe(300);
    expect(settings.workdayStart).toBe("09:00");
    expect(settings.theme).toBe("system");
  });

  it("should reject an event that ends before it starts", () => {
    expect(
      rejects(calendarEventSchema, {
        id: "event_1",
        title: "Standup",
        dateKey: "2026-01-05",
        startTime: "10:00",
        endTime: "09:00",
        createdAt: "2026-01-05T09:00:00.000Z",
        updatedAt: "2026-01-05T09:00:00.000Z",
      }),
    ).toBe(true);
  });
});
