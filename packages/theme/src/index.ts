/**
 * `@suite/theme` — the palette every Suite app shares.
 *
 * Pure data and pure functions: no React, no Electron, no filesystem. An app hands a theme
 * and a mode to `applyTheme` and its stylesheet reads `var(--ink)`; that is the entire
 * integration, and it is why Start (no Tailwind) and Canvas (all Tailwind) can use the same
 * package without either of them changing its build.
 *
 * What lives here and why:
 *
 * - `roles` — the vocabulary. A role is a job, never a colour.
 * - `contrast` — WCAG 2.x measurement and the floors, so "readable" is a test rather than an
 *   opinion. This is the module that stops a hand-written preset from shipping illegible.
 * - `theme` — the schema. Both modes are required, because a theme that forgets dark is a
 *   bug that only appears after sunset.
 * - `presets` — the themes that ship. Suite first, so the default changes nothing.
 * - `scale` — type, density, legibility, radius, elevation and motion as custom properties, so
 *   a superapp can publish one record and a miniapp's utilities follow it. Legibility is the additive
 *   tablet axis; density stays room-only.
 * - `apply` — the one function an app calls.
 */
export {
  applyTheme,
  colorSchemeFor,
  cssVariableFor,
  cssVariables,
  type Paintable,
} from "./apply.js";
export {
  CONTRAST_LARGE,
  CONTRAST_TEXT,
  CONTRAST_UI,
  contrastRatio,
  INK_CANDIDATES,
  type InkChoice,
  isMeasurable,
  luminance,
  pickInk,
} from "./contrast.js";
export {
  DEFAULT_THEME_ID,
  defaultTheme,
  PRESETS,
  presetById,
  resolveThemeId,
  THEME_ID_ALIASES,
} from "./presets/index.js";
export {
  CHART_ROLES,
  type ChartRole,
  HUE_ROLES,
  type HueRole,
  isThemeRole,
  MARK_ROLES,
  type MarkRole,
  PAINT_INK,
  PAINT_ROLES,
  type PaintRole,
  REQUIRED_ROLES,
  THEME_ROLES,
  type ThemeRole,
  type ThemeValues,
} from "./roles.js";
export {
  applyScale,
  DEFAULT_DENSITY,
  DEFAULT_LEGIBILITY,
  DENSITIES,
  DENSITY_LABELS,
  DENSITY_SCALE,
  type Density,
  type DensityMetrics,
  DURATION_SCALE,
  DURATIONS,
  type Duration,
  densityVariables,
  EASE_STANDARD,
  LEGIBILITIES,
  LEGIBILITY_LABELS,
  LEGIBILITY_SCALE,
  type Legibility,
  type LegibilityMetrics,
  legibilityVariables,
  motionVariables,
  RADIUS_ROLES,
  RADIUS_SCALE,
  type RadiusRole,
  radiusVariables,
  SHADOW_ROLES,
  SHADOW_SCALE,
  type ShadowRole,
  scaleVariables,
  shadowVariables,
  TYPE_ROLES,
  TYPE_SCALE,
  type TypeRole,
  type TypeStep,
  typeVariableFor,
  typeVariables,
} from "./scale.js";
export {
  isSuiteTheme,
  isThemeMode,
  ROLE_ORDER,
  SUITE_THEME_FORMAT,
  type SuiteTheme,
  THEME_CONTRACT_VERSION,
  THEME_MODES,
  type ThemeMode,
  valuesFor,
} from "./theme.js";
