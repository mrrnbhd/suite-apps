import { Effect, Schema } from "effect";
import {
  type ContractIssue,
  type ContractParse,
  parseWith,
  strictRecord,
  strictSchema,
} from "./parse.js";

/**
 * Widgets — a superapp surface that shows one thing an app declares.
 *
 * The decision is [Widgets and the dashboard](../../../docs/reference/decisions.md#widgets-and-the-dashboard).
 * Two halves live here and nowhere else:
 *
 * 1. **The descriptor.** An app says what a widget is called, how big it may be and which
 *    fields it takes. It carries no code, no page and no document: the superapp renders the
 *    fields itself, which is what lets a superapp that never reads a document show a widget.
 * 2. **The capture.** The superapp hands over one record of strings; the app validates it
 *    against its own schema, writes through its own document layer and answers with a
 *    sentence. Nothing in the shape names a file, a path or a document.
 *
 * A widget id is app-local — `quick-task` — and the superapp registers it as
 * `<app id>.<widget id>` so two apps cannot collide and a superapp widget such as `desk.apps`
 * is an ordinary entry in the same table.
 */

const WIDGET_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/u;

/** An id inside one app's manifest, or one field's name in a capture. */
export const suiteWidgetIdSchema = Schema.String.check(
  Schema.isPattern(WIDGET_ID_PATTERN, {
    message: "a widget id is lower kebab-case, 1-32 characters",
  }),
);

/**
 * The size classes a layout may place a widget at.
 *
 * The Screen is a four-cell-wide grid: one or two cells in each direction, or the whole
 * row. `full` is what the app grid uses by default. A widget declares the subset it can
 * draw, so adding a class here never forces a widget to support it.
 */
export const SUITE_WIDGET_SIZES = ["1x1", "1x2", "2x1", "2x2", "full"] as const;
export const suiteWidgetSizeSchema = Schema.Literals(SUITE_WIDGET_SIZES);
export type SuiteWidgetSize = (typeof SUITE_WIDGET_SIZES)[number];

/**
 * What a widget may do beyond rendering.
 *
 * One capability in phase 1. It is listed *and* named by the action, and the descriptor
 * refuses the two disagreeing: a widget that declares a capture without the capability
 * would be a superapp granting itself a write path.
 */
export const SUITE_WIDGET_CAPABILITIES = ["capture"] as const;
export const suiteWidgetCapabilitySchema = Schema.Literals(SUITE_WIDGET_CAPABILITIES);
export type SuiteWidgetCapability = (typeof SUITE_WIDGET_CAPABILITIES)[number];

/**
 * The input a declared field asks the superapp to draw.
 *
 * Deliberately three: a line of text, a calendar day, a whole number. A widget that
 * needs a richer editor opens the full app instead; growing this list is how a widget
 * turns into the page builder the decision rejects.
 */
export const SUITE_WIDGET_FIELD_TYPES = ["text", "day", "number"] as const;
export const suiteWidgetFieldTypeSchema = Schema.Literals(SUITE_WIDGET_FIELD_TYPES);
export type SuiteWidgetFieldType = (typeof SUITE_WIDGET_FIELD_TYPES)[number];

const uint = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

export const suiteWidgetFieldSchema = strictSchema(
  Schema.Struct({
    /** The key this field's value carries in the capture. */
    id: suiteWidgetIdSchema,
    label: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
    type: suiteWidgetFieldTypeSchema,
    required: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
    /** A ceiling the superapp enforces while typing. Text fields only: a day and a number have one. */
    maxLength: Schema.optional(uint(1, 500)),
  }).check(
    Schema.makeFilter((field) =>
      field.maxLength !== undefined && field.type !== "text"
        ? { path: ["maxLength"], issue: "only a text field has a length ceiling" }
        : undefined,
    ),
  ),
);

export type SuiteWidgetField = typeof suiteWidgetFieldSchema.Type;

/**
 * One instance setting a widget declares.
 *
 * A setting is descriptor data, not a capture value: it says how this placement of the
 * widget is configured, and it lives on the superapp's Screen beside the size. The shape is
 * deliberately the same three field types as a capture field, with one addition: a
 * `default` the superapp applies when the Screen has no value saved yet.
 */
export const suiteWidgetSettingSchema = strictSchema(
  Schema.Struct({
    /** The key this setting carries on the Screen and in a capture. */
    id: suiteWidgetIdSchema,
    label: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
    type: suiteWidgetFieldTypeSchema,
    /** The value a Screen gets when it has not saved one. A string, like every instance value. */
    default: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500))),
    required: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
    /** A ceiling the superapp enforces while typing. Text settings only. */
    maxLength: Schema.optional(uint(1, 500)),
  }).check(
    Schema.makeFilter((setting) => {
      if (setting.maxLength !== undefined && setting.type !== "text") {
        return { path: ["maxLength"], issue: "only a text setting has a length ceiling" };
      }
      if (setting.default !== undefined) {
        const problem = widgetSettingValueProblem(setting, setting.default);
        if (problem !== null) return { path: ["default"], issue: problem };
      }
      return undefined;
    }),
  ),
);

export type SuiteWidgetSetting = typeof suiteWidgetSettingSchema.Type;

/**
 * The settings a widget declares, with no duplicate keys.
 *
 * Optional on the descriptor: a widget without settings is exactly what every manifest
 * written before settings existed contains, and it stays valid.
 */
export const suiteWidgetSettingsSchema = Schema.Array(suiteWidgetSettingSchema)
  .check(Schema.isMaxLength(8))
  .check(
    Schema.makeFilter((settings) => {
      const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> =
        [];
      const seen = new Set<string>();
      settings.forEach((setting, index) => {
        if (seen.has(setting.id)) {
          issues.push({ path: [index, "id"], issue: `duplicate setting ${setting.id}` });
          return;
        }
        seen.add(setting.id);
      });
      return issues;
    }),
  );

function isCalendarDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return (
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day)
  );
}

/**
 * Why one instance value does not fit its declared setting, or null when it does.
 *
 * Shared by the descriptor (a default must fit its own field) and by a capture parser,
 * so a superapp and an app cannot disagree about what `number` or `day` means. Values stay
 * strings: the app parses the value it receives into its own type.
 */
export function widgetSettingValueProblem(
  setting: Pick<SuiteWidgetSetting, "type" | "maxLength">,
  value: string,
): string | null {
  if (setting.type === "number" && !/^-?\d+$/u.test(value)) return "expected a whole number";
  if (setting.type === "day" && !isCalendarDay(value)) return "expected a date as YYYY-MM-DD";
  if (
    setting.type === "text" &&
    setting.maxLength !== undefined &&
    value.length > setting.maxLength
  ) {
    return `at most ${setting.maxLength} characters`;
  }
  return null;
}

/**
 * The one action phase 1 defines.
 *
 * `fields` is the whole form. The superapp draws it with its own components, so the app
 * cannot style, script or lay it out; what it can do is say which values it needs and
 * what to call the button that sends them.
 */
export const suiteWidgetCaptureActionSchema = strictSchema(
  Schema.Struct({
    kind: Schema.Literal("capture"),
    submitLabel: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(32)).pipe(
      Schema.withDecodingDefault(Effect.succeed("Save")),
    ),
    fields: Schema.Array(suiteWidgetFieldSchema).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(8),
    ),
  }).check(
    Schema.makeFilter((action) => {
      const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> =
        [];
      const seen = new Set<string>();
      action.fields.forEach((field, index) => {
        if (seen.has(field.id)) {
          issues.push({ path: ["fields", index, "id"], issue: `duplicate field ${field.id}` });
          return;
        }
        seen.add(field.id);
      });
      return issues;
    }),
  ),
);

export type SuiteWidgetCaptureAction = typeof suiteWidgetCaptureActionSchema.Type;

/**
 * A discriminated union with one member today.
 *
 * Written as a union rather than a bare capture schema because the refusal an app needs
 * is "this build does not know that action", not "this field is missing". Adding `open`
 * or `status` later is a new member, and an older superapp refuses it at parse time.
 */
export const suiteWidgetActionSchema = strictSchema(Schema.Union([suiteWidgetCaptureActionSchema]));

export type SuiteWidgetAction = typeof suiteWidgetActionSchema.Type;

export const suiteWidgetSchema = strictSchema(
  Schema.Struct({
    id: suiteWidgetIdSchema,
    title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
    /** The size the app would like. The layout may place it at any class the superapp allows. */
    size: suiteWidgetSizeSchema,
    capabilities: Schema.Array(suiteWidgetCapabilitySchema).check(Schema.isMaxLength(8)),
    action: suiteWidgetActionSchema,
    /** How one placement is configured. Absent means the widget declares no settings. */
    settings: Schema.optional(suiteWidgetSettingsSchema),
  }).check(
    Schema.makeFilter((widget) =>
      !widget.capabilities.includes(widget.action.kind)
        ? {
            path: ["capabilities"],
            issue: `the ${widget.action.kind} action needs the ${widget.action.kind} capability`,
          }
        : undefined,
    ),
  ),
);

export type SuiteWidget = typeof suiteWidgetSchema.Type;

export const suiteWidgetsSchema = Schema.Array(suiteWidgetSchema)
  .check(Schema.isMaxLength(8))
  .check(
    Schema.makeFilter((widgets) => {
      const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> =
        [];
      const seen = new Set<string>();
      widgets.forEach((widget, index) => {
        if (seen.has(widget.id)) {
          issues.push({ path: [index, "id"], issue: `duplicate ${widget.id}` });
          return;
        }
        seen.add(widget.id);
      });
      return issues;
    }),
  );

/** The id a layout names a widget by: `<app id>.<widget id>`. */
export function widgetRegistryId(appId: string, widgetId: string): string {
  return `${appId}.${widgetId}`;
}

/**
 * Split a layout id back into its app and widget halves.
 *
 * Returns null for anything that is not exactly one dot between two valid ids, so a
 * layout file cannot smuggle a third segment or a superapp path into an id.
 */
export function splitWidgetRegistryId(
  value: string,
): { readonly appId: string; readonly widgetId: string } | null {
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [appId, widgetId] = parts;
  if (appId === undefined || widgetId === undefined) return null;
  if (!WIDGET_ID_PATTERN.test(appId) || !WIDGET_ID_PATTERN.test(widgetId)) return null;
  return { appId, widgetId };
}

/**
 * What a superapp sends when a person submits a capture.
 *
 * `values` is keyed by declared field id and every value is a string: the superapp draws a
 * text input, a date input and a number input, and an app that needs a number parses it
 * itself rather than trusting a shape it did not write. `settings` is the same rule for
 * the instance: the superapp applies the descriptor's defaults and sends one string per
 * declared setting, so the app can tell two placements of one widget apart.
 *
 * Both records default to empty, so a capture from a superapp that predates settings still
 * parses. The app named in the request is the one that owns the widget; the superapp never
 * sends a document.
 */
export const suiteWidgetCaptureSchema = strictSchema(
  Schema.Struct({
    widget: suiteWidgetIdSchema,
    action: Schema.Literal("capture"),
    values: strictRecord(suiteWidgetIdSchema, Schema.String.check(Schema.isMaxLength(500))),
    settings: strictRecord(suiteWidgetIdSchema, Schema.String.check(Schema.isMaxLength(500))).pipe(
      Schema.withDecodingDefault(Effect.succeed({})),
    ),
  }),
);

export type SuiteWidgetCapture = typeof suiteWidgetCaptureSchema.Type;

/**
 * What the app answers.
 *
 * A refusal is a real answer with a sentence, not an error code: the superapp shows the
 * sentence and the person decides. `open` is a `suite://` link the superapp parses before
 * opening, so the app cannot hand over a different scheme and have it launched.
 */
export const suiteWidgetCaptureResultSchema = strictSchema(
  Schema.Union([
    Schema.Struct({
      ok: Schema.Literal(true),
      message: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
      open: Schema.optional(Schema.String.check(Schema.isMaxLength(2048))),
    }),
    Schema.Struct({
      ok: Schema.Literal(false),
      message: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
    }),
  ]),
);

export type SuiteWidgetCaptureResult = typeof suiteWidgetCaptureResultSchema.Type;

export function parseWidgetCaptureResult(value: unknown): ContractParse<SuiteWidgetCaptureResult> {
  return parseWith(suiteWidgetCaptureResultSchema, value);
}

/**
 * Validate a capture against the widget that declared it.
 *
 * Called by the app receiving the capture, beside its own document schema. The contract
 * can check the shape the superapp promised — the widget id, the declared fields and
 * settings, what is required, the length ceiling, the setting's type — but it cannot
 * know what the values mean, and it does not try: `day` is still a string the app parses
 * into its own date type.
 *
 * Every issue is reported, so a person sees all three problems at once rather than one
 * per submission.
 */
export function parseWidgetCapture(
  value: unknown,
  widget: Pick<SuiteWidget, "id" | "action"> & {
    readonly settings?: readonly SuiteWidgetSetting[] | undefined;
  },
): ContractParse<SuiteWidgetCapture> {
  const base = parseWith(suiteWidgetCaptureSchema, value);
  if (!base.ok) return base;
  if (widget.action.kind !== "capture") {
    return {
      ok: false,
      issues: [{ path: "action", message: `${widget.id} declares no capture action` }],
    };
  }

  const issues: ContractIssue[] = [];
  const capture = base.value;
  if (capture.widget !== widget.id) {
    issues.push({
      path: "widget",
      message: `expected the ${widget.id} widget`,
    });
  }

  const declared = new Map(widget.action.fields.map((field) => [field.id, field]));
  for (const key of Object.keys(capture.values)) {
    if (!declared.has(key)) issues.push({ path: `values.${key}`, message: "not a declared field" });
  }

  for (const field of declared.values()) {
    const value = capture.values[field.id];
    if (value === undefined || value.trim().length === 0) {
      if (field.required) {
        issues.push({ path: `values.${field.id}`, message: "required" });
      }
      continue;
    }
    if (field.maxLength !== undefined && value.length > field.maxLength) {
      issues.push({
        path: `values.${field.id}`,
        message: `at most ${field.maxLength} characters`,
      });
    }
  }

  const declaredSettings = new Map((widget.settings ?? []).map((setting) => [setting.id, setting]));
  for (const key of Object.keys(capture.settings)) {
    if (!declaredSettings.has(key)) {
      issues.push({ path: `settings.${key}`, message: "not a declared setting" });
    }
  }

  for (const setting of declaredSettings.values()) {
    const value = capture.settings[setting.id];
    if (value === undefined) {
      if (setting.required && setting.default === undefined) {
        issues.push({ path: `settings.${setting.id}`, message: "required" });
      }
      continue;
    }
    if (value.trim().length === 0) {
      if (setting.required) {
        issues.push({ path: `settings.${setting.id}`, message: "required" });
      }
      continue;
    }
    const problem = widgetSettingValueProblem(setting, value);
    if (problem !== null) {
      issues.push({ path: `settings.${setting.id}`, message: problem });
    }
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: capture };
}
