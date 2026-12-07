import {
  CHART_ROLES,
  cssVariableFor,
  HUE_ROLES,
  MARK_ROLES,
  type MarkRole,
  PAINT_INK,
  PAINT_ROLES,
  PRESETS,
  type SuiteTheme,
  THEME_MODES,
  type ThemeMode,
  type ThemeRole,
} from "@suite/theme";

/**
 * The token board as data.
 *
 * Every value the board shows comes from `@suite/theme`; nothing here names a colour. The
 * matrix is intentionally the whole product: four presets, two modes, every role, so a preset
 * that forgets a role in one mode is visible as a gap rather than argued about in review.
 */

export type RoleGroupId = "paint" | "mark" | "hue" | "chart";

export interface RoleGroup {
  readonly id: RoleGroupId;
  readonly title: string;
  readonly note: string;
  readonly roles: readonly ThemeRole[];
}

export const ROLE_GROUPS: readonly RoleGroup[] = [
  {
    id: "paint",
    title: "Paint",
    note: "Backgrounds. Every paint carries a paired ink.",
    roles: PAINT_ROLES,
  },
  {
    id: "mark",
    title: "Mark",
    note: "Text, lines and focus. Never painted as a background.",
    roles: MARK_ROLES,
  },
  {
    id: "hue",
    title: "Hue",
    note: "Section, card and tag identity, named by hue rather than meaning.",
    roles: HUE_ROLES,
  },
  {
    id: "chart",
    title: "Chart",
    note: "One series vocabulary for every miniapp.",
    roles: CHART_ROLES,
  },
];

/** A role that is painted as a background; mark and chart roles are foreground values. */
const PAINTED_ROLES: ReadonlySet<ThemeRole> = new Set<ThemeRole>([...PAINT_ROLES, ...HUE_ROLES]);

/** The ink a painted role carries, from the same preset and mode. */
const PAINT_INK_LOOKUP: ReadonlyMap<string, MarkRole> = new Map(Object.entries(PAINT_INK));

export interface BoardColumn {
  readonly id: string;
  readonly preset: SuiteTheme;
  readonly mode: ThemeMode;
  readonly label: string;
}

/** The eight columns: each preset in light, then dark. */
export const BOARD_COLUMNS: readonly BoardColumn[] = PRESETS.flatMap((preset) =>
  THEME_MODES.map((mode) => ({
    id: `${preset.id}-${mode}`,
    preset,
    mode,
    label: `${preset.name} · ${mode}`,
  })),
);

/** The role's value in the column's preset and mode. */
export function tokenValue(column: BoardColumn, role: ThemeRole): string {
  return column.preset[column.mode][role];
}

/** The ink the cell's text uses; every value is still the column's own. */
export function inkValue(column: BoardColumn, role: ThemeRole): string {
  const ink = PAINT_INK_LOOKUP.get(role) ?? "ink";
  return column.preset[column.mode][ink];
}

export function cssVariable(role: ThemeRole): string {
  return cssVariableFor(role);
}

export function isPainted(role: ThemeRole): boolean {
  return PAINTED_ROLES.has(role);
}

export function swatchInk(role: ThemeRole): MarkRole {
  return PAINT_INK_LOOKUP.get(role) ?? "ink";
}
