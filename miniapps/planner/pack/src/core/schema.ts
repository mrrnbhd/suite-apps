import { Effect, Schema } from "effect";

/**
 * Planner's document format.
 *
 * A `DateKey` is a calendar day in the person's local zone, formatted
 * `yyyy-MM-dd`; it is not an instant and it is never converted through UTC.
 * `ClockTime` is a wall-clock `HH:mm` in that same local day. Timestamps
 * (`createdAt`, `remindAt`, …) are ISO instants in UTC and are the only values
 * that carry an absolute point in time. There is no stored timezone: the
 * device's zone is the one the document is read in, which is what makes a day
 * page mean the same thing after a move.
 *
 * Every record is an Effect `Schema`, so an untrusted stored value is decoded
 * once at the document boundary and the rest of the core works with the parsed
 * type.
 */

/** The version this build writes. */
export const SCHEMA_VERSION = 3 as const;
/** The versions this build can migrate. */
export const LEGACY_SCHEMA_VERSIONS = [1, 2] as const;

const timestamp = Schema.String.check(
  Schema.makeFilter((value: string) =>
    Number.isNaN(Date.parse(value)) ? "Expected an ISO timestamp" : undefined,
  ),
);

export const dateKeySchema = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u, { message: "Expected a yyyy-MM-dd date" }),
);

export const clockTimeSchema = Schema.String.check(
  Schema.isPattern(/^([01]\d|2[0-3]):[0-5]\d$/u, { message: "Expected HH:MM" }),
);

const nonEmpty = Schema.String.check(Schema.isMinLength(1));

export const taskStatusSchema = Schema.Literals(["inbox", "planned", "done"]);

export const checklistItemSchema = Schema.Struct({
  id: nonEmpty,
  title: Schema.String,
  done: Schema.Boolean,
});

export const recurrenceSchema = Schema.Struct({
  frequency: Schema.Literals(["daily", "weekly", "monthly"]),
  interval: Schema.Int.check(Schema.isGreaterThan(0)).pipe(
    Schema.withDecodingDefault(Effect.succeed(1)),
  ),
  weekdays: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 })))
    .pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  until: Schema.NullOr(dateKeySchema).pipe(
    Schema.withDecodingDefault(Effect.succeed(null)),
  ),
});

const withDefault = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefault<S>(Effect.succeed(value))(schema);

export const taskSchema = Schema.Struct({
  id: nonEmpty,
  title: Schema.String,
  projectId: withDefault(Schema.NullOr(Schema.String), null),
  tagIds: withDefault(Schema.Array(Schema.String), []),
  status: withDefault(taskStatusSchema, "inbox"),
  estimateMinutes: withDefault(
    Schema.NullOr(Schema.Int.check(Schema.isGreaterThan(0))),
    null,
  ),
  scheduledFor: withDefault(Schema.NullOr(dateKeySchema), null),
  order: withDefault(Schema.Number, 0),
  dueAt: withDefault(Schema.NullOr(timestamp), null),
  remindAt: withDefault(Schema.NullOr(timestamp), null),
  remindedAt: withDefault(Schema.NullOr(timestamp), null),
  recurrence: withDefault(Schema.NullOr(recurrenceSchema), null),
  recurrenceCompletions: withDefault(Schema.Array(dateKeySchema), []),
  priority: withDefault(
    Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3 }))),
    null,
  ),
  source: withDefault(Schema.NullOr(Schema.String), null),
  checklist: withDefault(Schema.Array(checklistItemSchema), []),
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: withDefault(Schema.NullOr(timestamp), null),
});

export const projectSchema = Schema.Struct({
  id: nonEmpty,
  name: nonEmpty,
  color: withDefault(Schema.NullOr(Schema.String), null),
  archivedAt: withDefault(Schema.NullOr(timestamp), null),
  createdAt: timestamp,
});

export const tagSchema = Schema.Struct({
  id: nonEmpty,
  name: nonEmpty,
  color: withDefault(Schema.NullOr(Schema.String), null),
  createdAt: timestamp,
});

const calendarEventShape = Schema.Struct({
  id: nonEmpty,
  title: nonEmpty,
  dateKey: dateKeySchema,
  startTime: clockTimeSchema,
  endTime: clockTimeSchema,
  notes: withDefault(Schema.String, ""),
  color: withDefault(Schema.NullOr(Schema.String), null),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const calendarEventSchema = calendarEventShape.check(
  Schema.makeFilter((event: Schema.Schema.Type<typeof calendarEventShape>) =>
    event.endTime > event.startTime ? undefined : "An event must end after it starts",
  ),
);

export const dayRecordSchema = Schema.Struct({
  dateKey: dateKeySchema,
  intention: withDefault(Schema.String, ""),
  shutdownNote: withDefault(Schema.String, ""),
  capacityMinutesOverride: withDefault(
    Schema.NullOr(Schema.Int.check(Schema.isGreaterThan(0))),
    null,
  ),
  plannedAt: withDefault(Schema.NullOr(timestamp), null),
  shutdownAt: withDefault(Schema.NullOr(timestamp), null),
});

export const focusSessionSchema = Schema.Struct({
  id: nonEmpty,
  taskId: withDefault(Schema.NullOr(Schema.String), null),
  startedAt: timestamp,
  plannedMinutes: Schema.Int.check(Schema.isGreaterThan(0)),
  endedAt: withDefault(Schema.NullOr(timestamp), null),
});

export const settingsSchema = Schema.Struct({
  weekStartsOn: withDefault(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 })), 1),
  workdayStart: withDefault(clockTimeSchema, "09:00"),
  workdayEnd: withDefault(clockTimeSchema, "17:00"),
  dailyCapacityMinutes: withDefault(Schema.Int.check(Schema.isGreaterThan(0)), 300),
  defaultEstimateMinutes: withDefault(Schema.Int.check(Schema.isGreaterThan(0)), 30),
  theme: withDefault(Schema.Literals(["system", "light", "dark"]), "system"),
  remindersEnabled: withDefault(Schema.Boolean, true),
  /**
   * When this build first asked the platform for notification permission, or null.
   *
   * Added in schema 2. The platform remembers a decision, but a revoked permission resets it to
   * "ask again", so recording the ask is what lets the app show "reminders are blocked" instead of
   * opening the same prompt every time the document changes.
   */
  notificationsAskedAt: withDefault(Schema.NullOr(timestamp), null),
});

export const workspaceMetaSchema = Schema.Struct({
  workspaceId: nonEmpty,
  schemaVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  createdAt: timestamp,
});

export type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

export type TaskStatus = Schema.Schema.Type<typeof taskStatusSchema>;
export type ChecklistItem = Mutable<Schema.Schema.Type<typeof checklistItemSchema>>;
export type Recurrence = Mutable<Schema.Schema.Type<typeof recurrenceSchema>>;
export type Task = Mutable<Schema.Schema.Type<typeof taskSchema>>;
export type Project = Mutable<Schema.Schema.Type<typeof projectSchema>>;
export type Tag = Mutable<Schema.Schema.Type<typeof tagSchema>>;
export type CalendarEvent = Mutable<Schema.Schema.Type<typeof calendarEventSchema>>;
export type DayRecord = Mutable<Schema.Schema.Type<typeof dayRecordSchema>>;
export type FocusSession = Mutable<Schema.Schema.Type<typeof focusSessionSchema>>;
export type Settings = Mutable<Schema.Schema.Type<typeof settingsSchema>>;
export type WorkspaceMeta = Mutable<Schema.Schema.Type<typeof workspaceMetaSchema>>;

/** Decode a stored record synchronously, for the Loro writer's own invariants. */
export function decodeSync<S extends Schema.Constraint>(
  schema: S,
  value: unknown,
): Mutable<Schema.Schema.Type<S>> {
  return Schema.decodeUnknownSync(
    schema as unknown as Schema.ConstraintDecoder<unknown>,
  )(value) as Mutable<Schema.Schema.Type<S>>;
}
