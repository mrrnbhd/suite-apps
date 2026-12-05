import { Effect, Schema } from "effect";
import {
  type ContractIssue,
  describeIssues,
  parseWith,
  type SuiteWidgetSize,
  splitWidgetRegistryId,
  strictRecord,
  strictSchema,
  suiteWidgetIdSchema,
  suiteWidgetSizeSchema,
} from "../contracts/index.js";

/**
 * A Screen — the superapp's composition of widget instances.
 *
 * The decision is [Widgets and Screens](../../../docs/reference/decisions.md#widgets-and-screens).
 * A Screen is the superapp's document, not an app's: it names which widgets are placed, at
 * what size and with which instance settings. It carries no app data, no code and no
 * path. The Loro half lives in `document.ts`; this module is the shape and its parser.
 *
 * Two rules shape the parser:
 *
 * - A registry id stays whatever the Screen says. This package does not know which apps
 *   are installed, so an id it cannot resolve is retained, not dropped. The superapp draws
 *   the unknown tile and keeps the entry.
 * - A newer version is refused with a sentence. Guessing at a shape written by a
 *   future build is how one field silently becomes another.
 */

export const SUITE_SCREEN_FORMAT = "suite.screen";

/** Bumped when the shape changes; an older reader refuses rather than guesses. */
export const SUITE_SCREEN_VERSION = 3;

/** The placement budget, rows included. Keeps one Screen bounded on every superapp. */
export const MAX_SCREEN_PLACEMENTS = 64;

/** How long one committed placement change stays undoable. */
export const SCREEN_UNDO_WINDOW_MS = 6000;

/** The Screen is a four-cell-wide grid; `x + w` may never exceed it. */
export const SCREEN_GRID_COLUMNS = 4;

/**
 * How many cells a size class claims.
 *
 * The class is the one source of truth for a placement's dimensions; `x` and `y` say
 * where it starts. Keeping `w`/`h` derived from the class avoids two truths that can
 * disagree after an edit or a hand-written file.
 */
export function sizeCells(size: SuiteWidgetSize): { readonly w: number; readonly h: number } {
  switch (size) {
    case "1x1":
      return { w: 1, h: 1 };
    case "1x2":
      return { w: 1, h: 2 };
    case "2x1":
      return { w: 2, h: 1 };
    case "2x2":
      return { w: 2, h: 2 };
    case "full":
      return { w: SCREEN_GRID_COLUMNS, h: 1 };
  }
}

/** Where a placement starts, bounded to the grid. */
const placementFields = {
  x: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: SCREEN_GRID_COLUMNS - 1 })),
  y: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: MAX_SCREEN_PLACEMENTS })),
};

/** The cells one placement already claims. */
export interface OccupiedPlacement {
  readonly x: number;
  readonly y: number;
  readonly size: SuiteWidgetSize;
}

/**
 * The first free cell for a new placement, scanning left to right and top to bottom.
 *
 * A new widget has no coordinates until it is placed. The superapp asks for the first cell
 * that fits, which is what keeps "Add widget" deterministic and non-overlapping. The
 * fallback appends below every occupied row rather than refusing the add.
 */
export function findFreePlacement(
  occupied: readonly OccupiedPlacement[],
  size: SuiteWidgetSize,
): { readonly x: number; readonly y: number } {
  const taken = new Set<string>();
  let deepest = 0;
  for (const entry of occupied) {
    const cells = sizeCells(entry.size);
    deepest = Math.max(deepest, entry.y + cells.h);
    for (let dy = 0; dy < cells.h; dy += 1) {
      for (let dx = 0; dx < cells.w; dx += 1) {
        taken.add(`${entry.y + dy}:${entry.x + dx}`);
      }
    }
  }
  const cells = sizeCells(size);
  for (let y = 0; y <= deepest; y += 1) {
    for (let x = 0; x + cells.w <= SCREEN_GRID_COLUMNS; x += 1) {
      let free = true;
      for (let dy = 0; dy < cells.h && free; dy += 1) {
        for (let dx = 0; dx < cells.w; dx += 1) {
          if (taken.has(`${y + dy}:${x + dx}`)) {
            free = false;
            break;
          }
        }
      }
      if (free) return { x, y };
    }
  }
  return { x: 0, y: deepest };
}

/** One placement a drop or resize must work around. */
export interface PlacedWidget extends OccupiedPlacement {
  readonly registryId: string;
}

/** One placement the superapp must move before applying the requested one. */
export interface PlacementMove {
  readonly registryId: string;
  readonly x: number;
  readonly y: number;
}

export type PlacementPlan =
  | {
      readonly ok: true;
      readonly x: number;
      readonly y: number;
      /** Occupied tiles that must move down before the requested tile lands. */
      readonly moves: readonly PlacementMove[];
    }
  | {
      readonly ok: false;
      readonly reason: "full" | "outside";
      readonly message: string;
    };

export interface PlacementRequest {
  readonly registryId: string;
  readonly x: number;
  readonly y: number;
  readonly size: SuiteWidgetSize;
}

export interface PlacementOptions {
  /** True when the request adds a placement rather than moving an existing one. */
  readonly adding?: boolean;
  /** The superapp's ceiling, normally `MAX_SCREEN_PLACEMENTS`. */
  readonly limit?: number;
}

function cellsOf(entry: PlacedWidget): ReadonlySet<string> {
  const cells = sizeCells(entry.size);
  const taken = new Set<string>();
  for (let dy = 0; dy < cells.h; dy += 1) {
    for (let dx = 0; dx < cells.w; dx += 1) {
      taken.add(`${entry.y + dy}:${entry.x + dx}`);
    }
  }
  return taken;
}

function firstFreeBelow(
  taken: ReadonlySet<string>,
  size: SuiteWidgetSize,
  startY: number,
  limit: number,
): { readonly x: number; readonly y: number } | null {
  const cells = sizeCells(size);
  for (let y = startY; y + cells.h <= limit; y += 1) {
    for (let x = 0; x + cells.w <= SCREEN_GRID_COLUMNS; x += 1) {
      let free = true;
      for (let dy = 0; dy < cells.h && free; dy += 1) {
        for (let dx = 0; dx < cells.w; dx += 1) {
          if (taken.has(`${y + dy}:${x + dx}`)) {
            free = false;
            break;
          }
        }
      }
      if (free) return { x, y };
    }
  }
  return null;
}

/**
 * Resolve one drop or resize without ever writing an overlap.
 *
 * A requested placement keeps its target; an occupied neighbour is moved to the first
 * free cell at or below the target's bottom row. The superapp applies `moves` first, then
 * the requested position, through the document's `place` primitive. The ceiling is the
 * Screen's placement budget; an add is refused whole rather than half-applied.
 */
export function planPlacement(
  occupied: readonly PlacedWidget[],
  request: PlacementRequest,
  options: PlacementOptions = {},
): PlacementPlan {
  const limit = options.limit ?? MAX_SCREEN_PLACEMENTS;
  const cells = sizeCells(request.size);
  if (
    !Number.isInteger(request.x) ||
    !Number.isInteger(request.y) ||
    request.x < 0 ||
    request.y < 0 ||
    request.x + cells.w > SCREEN_GRID_COLUMNS ||
    request.y + cells.h > limit
  ) {
    return {
      ok: false,
      reason: "outside",
      message: "That tile does not fit on the four-column grid.",
    };
  }
  if (options.adding === true && occupied.length >= limit) {
    return {
      ok: false,
      reason: "full",
      message: `This Screen has ${limit} widgets, the most it holds. Remove one to add another.`,
    };
  }

  const others = occupied.filter((entry) => entry.registryId !== request.registryId);
  const target = new Set<string>();
  for (let dy = 0; dy < cells.h; dy += 1) {
    for (let dx = 0; dx < cells.w; dx += 1) {
      target.add(`${request.y + dy}:${request.x + dx}`);
    }
  }

  const taken = new Set<string>();
  for (const entry of others) {
    for (const cell of cellsOf(entry)) taken.add(cell);
  }

  const moves: PlacementMove[] = [];
  const startY = request.y + cells.h;
  for (const entry of others) {
    const entryCells = cellsOf(entry);
    if (![...entryCells].some((cell) => target.has(cell))) continue;
    for (const cell of entryCells) taken.delete(cell);
    const free = firstFreeBelow(taken, entry.size, startY, limit);
    if (free === null) {
      return {
        ok: false,
        reason: "full",
        message: "There is no room below. Home has reached the bottom of this Screen.",
      };
    }
    const moved: PlacedWidget = { ...entry, ...free };
    for (const cell of cellsOf(moved)) taken.add(cell);
    moves.push({ registryId: entry.registryId, ...free });
  }

  return { ok: true, x: request.x, y: request.y, moves };
}

/** How many placements a Screen holds, counting row children. */
export function screenPlacementCount(entries: readonly ScreenEntry[]): number {
  return entries.reduce((count, entry) => count + (isScreenRow(entry) ? entry.items.length : 1), 0);
}

/** A Screen's own id. The superapp chooses the file path; this is never a path itself. */
const SCREEN_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;

export const suiteScreenIdSchema = Schema.String.check(
  Schema.isPattern(SCREEN_ID_PATTERN, {
    message: "a screen id is lower kebab-case, 1-64 characters",
  }),
);

export const suiteScreenNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(120),
);

/**
 * The key an instance setting uses.
 *
 * It is the descriptor's settings field id, so it follows the widget id grammar. The
 * value is always a string: the descriptor says whether it is text, a day or a number,
 * and the app parses it when a capture arrives.
 */
export const suiteScreenSettingsSchema = strictRecord(
  suiteWidgetIdSchema,
  Schema.String.check(Schema.isMaxLength(500)),
);

/** `<app id>.<widget id>`, with the contract's own splitter as the only definition. */
export const suiteScreenRegistryIdSchema = Schema.String.check(
  Schema.makeFilter((value) =>
    splitWidgetRegistryId(value) !== null ? undefined : "a registry id is <app id>.<widget id>",
  ),
);

export const suiteScreenWidgetSchema = strictSchema(
  Schema.Struct({
    registryId: suiteScreenRegistryIdSchema,
    size: suiteWidgetSizeSchema,
    ...placementFields,
    settings: Schema.optional(suiteScreenSettingsSchema),
  }),
);

export type SuiteScreenWidget = typeof suiteScreenWidgetSchema.Type;

/**
 * How a row behaves when its window is wider than a phone.
 *
 * `row` shares the width by weight and wraps; `carousel` keeps one scrolling line at
 * every width. Every row becomes a horizontal, snapping line at phone width, so two
 * widgets never squeeze into unreadable half columns.
 */
export const SCREEN_ROW_LAYOUTS = ["row", "carousel"] as const;
export const suiteScreenRowLayoutSchema = Schema.Literals(SCREEN_ROW_LAYOUTS);
export type ScreenRowLayout = (typeof SCREEN_ROW_LAYOUTS)[number];

/**
 * One child of a row.
 *
 * `weight` is the relative width on a wide window: two items at 2 and 1 take two
 * thirds and one third. It is not pixels and not a grid column, so the same Screen
 * lays out on a desktop and a phone without a second model.
 */
export const suiteScreenRowItemSchema = strictSchema(
  Schema.Struct({
    registryId: suiteScreenRegistryIdSchema,
    weight: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 12 })),
    settings: Schema.optional(suiteScreenSettingsSchema),
  }),
);

export type SuiteScreenRowItem = typeof suiteScreenRowItemSchema.Type;

/** A row groups widgets one level deep. A row cannot contain a row or a Screen. */
export const suiteScreenRowSchema = strictSchema(
  Schema.Struct({
    kind: Schema.Literal("row"),
    size: suiteWidgetSizeSchema,
    ...placementFields,
    layout: suiteScreenRowLayoutSchema.pipe(Schema.withDecodingDefault(Effect.succeed("row"))),
    items: Schema.Array(suiteScreenRowItemSchema).check(
      Schema.isMinLength(2),
      Schema.isMaxLength(8),
    ),
  }),
);

export type SuiteScreenRow = typeof suiteScreenRowSchema.Type;

export const suiteScreenEntrySchema = strictSchema(
  Schema.Union([suiteScreenWidgetSchema, suiteScreenRowSchema]),
);

export type ScreenEntry = typeof suiteScreenEntrySchema.Type;

/** Whether one entry is the row primitive. */
export function isScreenRow(entry: unknown): entry is SuiteScreenRow {
  return (
    typeof entry === "object" &&
    entry !== null &&
    !Array.isArray(entry) &&
    (entry as Record<string, unknown>).kind === "row"
  );
}

/** The registry ids one entry places, in document order. */
export function screenEntryRegistryIds(entry: ScreenEntry): readonly string[] {
  return isScreenRow(entry) ? entry.items.map((item) => item.registryId) : [entry.registryId];
}

/**
 * The whole document. A field the schema does not declare is refused: a JSON key such as
 * `entry`, `html`, `script`, `path`, `document` or `data` is refused, so a Screen cannot
 * grow into a page builder or a second copy of app data.
 */
export const suiteScreenSchema = strictSchema(
  Schema.Struct({
    format: Schema.Literal(SUITE_SCREEN_FORMAT),
    version: Schema.Literal(SUITE_SCREEN_VERSION),
    id: suiteScreenIdSchema,
    name: suiteScreenNameSchema,
    widgets: Schema.Array(suiteScreenEntrySchema).check(Schema.isMaxLength(MAX_SCREEN_PLACEMENTS)),
  }).check(
    Schema.makeFilter((screen) => {
      const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> =
        [];
      const seen = new Set<string>();
      let placements = 0;

      screen.widgets.forEach((entry, index) => {
        const cells = sizeCells(entry.size);
        if (entry.x + cells.w > SCREEN_GRID_COLUMNS) {
          issues.push({
            path: ["widgets", index, "x"],
            issue: `a ${entry.size} tile does not fit at column ${entry.x}`,
          });
        }

        const items = isScreenRow(entry) ? entry.items : [entry];
        placements += items.length;

        items.forEach((item, itemIndex) => {
          if (seen.has(item.registryId)) {
            issues.push({
              path: isScreenRow(entry)
                ? ["widgets", index, "items", itemIndex, "registryId"]
                : ["widgets", index, "registryId"],
              issue: `duplicate ${item.registryId}`,
            });
            return;
          }
          seen.add(item.registryId);
        });
      });

      if (placements > MAX_SCREEN_PLACEMENTS) {
        issues.push({
          path: ["widgets"],
          issue: `a Screen places at most ${MAX_SCREEN_PLACEMENTS} widgets`,
        });
      }
      return issues;
    }),
  ),
);

export type Screen = typeof suiteScreenSchema.Type;

export type ScreenRefusalReason = "corrupt" | "newer";

/** The refusal a superapp shows. `message` is a complete sentence, not a code. */
export interface ScreenRefusal {
  readonly ok: false;
  readonly reason: ScreenRefusalReason;
  readonly message: string;
  readonly issues: readonly ContractIssue[];
}

export type ScreenParse = { readonly ok: true; readonly value: Screen } | ScreenRefusal;

export function corruptScreenRefusal(
  message: string,
  issues: readonly ContractIssue[] = [],
): ScreenRefusal {
  return { ok: false, reason: "corrupt", message, issues };
}

/** Build the refusal a superapp shows when a snapshot or state is not a Screen. */
export function screenCorruption(
  message: string,
  issues: readonly ContractIssue[] = [],
): ScreenRefusal {
  return corruptScreenRefusal(message, issues);
}

/**
 * Parse one Screen.
 *
 * `format` is checked first so a dashboard or an app document says "not a screen"
 * rather than listing missing fields. A numeric version above this build's is the one
 * case that gets a distinct reason and sentence: the superapp can explain it and leave the
 * file alone. An older version is migrated by `migration.ts`, not guessed at here.
 */
export function parseScreen(value: unknown): ScreenParse {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return screenCorruption("This file is not a Suite screen.");
  }

  const raw = value as Record<string, unknown>;
  if (raw.format !== SUITE_SCREEN_FORMAT) {
    return screenCorruption("This file is not a Suite screen.");
  }

  if (
    typeof raw.version === "number" &&
    Number.isInteger(raw.version) &&
    raw.version > SUITE_SCREEN_VERSION
  ) {
    return {
      ok: false,
      reason: "newer",
      message:
        "This screen was written by a newer Suite, so this version cannot open it. Open it in a newer Suite Desk. The file has been left alone.",
      issues: [],
    };
  }

  const parsed = parseWith(suiteScreenSchema, value);
  if (!parsed.ok) {
    return screenCorruption(
      `This screen could not be read: ${describeIssues(parsed.issues)}.`,
      parsed.issues,
    );
  }
  return { ok: true, value: parsed.value };
}
