import type { Paintable } from "./apply.js";

/**
 * Type sizes, control density, radius, elevation and motion, named.
 *
 * These are the second axis of the theme, after colour. Colour roles say what a thing *is*;
 * these say how big it is and how much room it gets.
 *
 * ## Why the values look like the ones they replaced
 *
 * The primitives used five unrelated pixel sizes and two control heights, and the obvious move
 * is a tidy scale with fewer steps. That is not this. Every value here reproduces what shipped,
 * because a type scale that arrives with a redesign is two changes wearing one coat: nobody can
 * tell afterwards which difference was the tidying and which was the accident.
 *
 * So `caption` is 11px because footers were 11px, and `label` is 12px because selects were 12px.
 * Consolidating 12 into 13 is worth doing once somebody can look at it and decide, and that is a
 * separate change from naming the values we already had.
 *
 * ## Density is not type
 *
 * Density changes room — control heights, padding, gaps — and never font size. A phone that
 * raises the system font scale *and* a density that raises type would multiply, and 1.3 scale at
 * an already-large type size is a layout nobody measured. The system owns type size; this owns
 * space.
 *
 * ## Radius, elevation and motion wear Tailwind's names
 *
 * Since Tailwind 4 a utility reads a custom property: `rounded-md` is
 * `border-radius: var(--radius-md)`, `shadow-xl` is `box-shadow: var(--shadow-xl)`. So the names
 * here are Tailwind's, not new vocabulary — publishing the record on `:root` is what lets a superapp
 * reach a miniapp's utilities across an origin, and the values are Tailwind's defaults exactly so
 * that doing it changes no pixel. A step nothing reads is not added: `--radius-full` is absent
 * because `rounded-full` compiles to `calc(infinity * 1px)` rather than to a variable.
 *
 * Motion is the exception, because Tailwind has no per-use duration variable to override. The
 * durations are named for the job instead, and `base` is the 150ms a `transition-colors` already
 * runs at.
 */

export const TYPE_ROLES = ["caption", "label", "body", "title", "display"] as const;
export type TypeRole = (typeof TYPE_ROLES)[number];

export interface TypeStep {
  readonly size: string;
  readonly lineHeight: string;
}

/** The sizes that shipped, with line heights that were previously implicit. */
export const TYPE_SCALE: Readonly<Record<TypeRole, TypeStep>> = {
  caption: { size: "11px", lineHeight: "15px" },
  label: { size: "12px", lineHeight: "16px" },
  body: { size: "13px", lineHeight: "20px" },
  title: { size: "15px", lineHeight: "22px" },
  display: { size: "34px", lineHeight: "40px" },
};

/**
 * The density names, which are not ours.
 *
 * `@suite/go` already publishes `ThemeDensity` with these three values in `ModuleSuperapp`, so
 * reusing them means neither side has to translate. A fourth name would have been a fork with
 * extra steps.
 */
export const DENSITIES = ["compact", "cozy", "comfortable"] as const;
export type Density = (typeof DENSITIES)[number];

/** The one place the three density choices are written for people rather than code. */
export const DENSITY_LABELS: Record<Density, string> = {
  compact: "Compact",
  cozy: "Cozy",
  comfortable: "Comfortable",
};

export interface DensityMetrics {
  /** A full-size control: a primary button, a field. */
  readonly controlHeight: string;
  /** The small variant. */
  readonly controlHeightSmall: string;
  readonly controlPaddingX: string;
  readonly controlPaddingXSmall: string;
  readonly controlGap: string;
  readonly controlGapSmall: string;
  /** Vertical padding of a list row, such as a recent document. */
  readonly rowPaddingY: string;
}

/**
 * `cozy` is what shipped, exactly: a 36px button with 12px of side padding.
 *
 * That is the default, so adopting these tokens changes no desktop pixel. `comfortable` is the
 * one a touch superapp picks, and its 44px control height is the number mobile accessibility asks
 * for rather than a taste.
 */
export const DENSITY_SCALE: Readonly<Record<Density, DensityMetrics>> = {
  compact: {
    controlHeight: "32px",
    controlHeightSmall: "28px",
    controlPaddingX: "10px",
    controlPaddingXSmall: "8px",
    controlGap: "6px",
    controlGapSmall: "4px",
    rowPaddingY: "8px",
  },
  cozy: {
    controlHeight: "36px",
    controlHeightSmall: "32px",
    controlPaddingX: "12px",
    controlPaddingXSmall: "10px",
    controlGap: "8px",
    controlGapSmall: "6px",
    rowPaddingY: "10px",
  },
  comfortable: {
    controlHeight: "44px",
    controlHeightSmall: "40px",
    controlPaddingX: "16px",
    controlPaddingXSmall: "12px",
    controlGap: "10px",
    controlGapSmall: "8px",
    rowPaddingY: "14px",
  },
};

export const DEFAULT_DENSITY: Density = "cozy";

/**
 * The legibility names.
 *
 * Density owns room and type owns size, so a tablet that needs both larger never had a way to ask
 * for it: raising density alone would leave 13px body text, and raising the type scale alone would
 * leave 32px controls. This is the third, additive axis. It is `default` everywhere, so a phone
 * that never opts in renders the same pixels it did before the axis existed.
 */
export const LEGIBILITIES = ["default", "tablet"] as const;
export type Legibility = (typeof LEGIBILITIES)[number];

/** The one place the legibility choices are written for people rather than code. */
export const LEGIBILITY_LABELS: Record<Legibility, string> = {
  default: "Default",
  tablet: "Tablet",
};

export interface LegibilityMetrics {
  /** The type steps this axis publishes, overriding the default `TYPE_SCALE`. */
  readonly type: Readonly<Record<TypeRole, TypeStep>>;
  /** Pixels added to each density metric. Density still decides the starting point. */
  readonly control: {
    readonly controlHeight: number;
    readonly controlHeightSmall: number;
    readonly controlPaddingX: number;
    readonly controlPaddingXSmall: number;
    readonly controlGap: number;
    readonly controlGapSmall: number;
    readonly rowPaddingY: number;
  };
  /** A floor, not a replacement: a tablet control never lands below the touch target. */
  readonly controlFloor: {
    readonly controlHeight: number;
    readonly controlHeightSmall: number;
  };
}

/**
 * The tablet steps, added on top of whichever density a superapp published.
 *
 * The type sizes are one meaningful step above the defaults rather than a multiplier, because a
 * multiplier compounds with the system font scale and nobody has measured that layout. The
 * control floors are SC 2.5.5's 44px and its 40px companion; the additions keep a comfortable
 * density from being shrunk back to a desktop size.
 */
export const LEGIBILITY_SCALE: Readonly<Record<Legibility, LegibilityMetrics>> = {
  default: {
    type: TYPE_SCALE,
    control: {
      controlHeight: 0,
      controlHeightSmall: 0,
      controlPaddingX: 0,
      controlPaddingXSmall: 0,
      controlGap: 0,
      controlGapSmall: 0,
      rowPaddingY: 0,
    },
    controlFloor: { controlHeight: 0, controlHeightSmall: 0 },
  },
  tablet: {
    type: {
      caption: { size: "12px", lineHeight: "16px" },
      label: { size: "13px", lineHeight: "18px" },
      body: { size: "15px", lineHeight: "22px" },
      title: { size: "17px", lineHeight: "24px" },
      display: { size: "38px", lineHeight: "46px" },
    },
    control: {
      controlHeight: 4,
      controlHeightSmall: 4,
      controlPaddingX: 2,
      controlPaddingXSmall: 2,
      controlGap: 2,
      controlGapSmall: 2,
      rowPaddingY: 2,
    },
    controlFloor: { controlHeight: 44, controlHeightSmall: 40 },
  },
};

export const DEFAULT_LEGIBILITY: Legibility = "default";

/** The custom property a type step publishes, and its line height. */
export function typeVariableFor(role: TypeRole): { size: string; lineHeight: string } {
  return { size: `--text-${role}`, lineHeight: `--leading-${role}` };
}

/** Every type step as custom properties. */
export function typeVariables(): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const role of TYPE_ROLES) {
    const names = typeVariableFor(role);
    out[names.size] = TYPE_SCALE[role].size;
    out[names.lineHeight] = TYPE_SCALE[role].lineHeight;
  }
  return out;
}

/** Every density metric as a custom property. */
export function densityVariables(density: Density): Readonly<Record<string, string>> {
  const metrics = DENSITY_SCALE[density];
  return {
    "--control-height": metrics.controlHeight,
    "--control-height-sm": metrics.controlHeightSmall,
    "--control-padding-x": metrics.controlPaddingX,
    "--control-padding-x-sm": metrics.controlPaddingXSmall,
    "--control-gap": metrics.controlGap,
    "--control-gap-sm": metrics.controlGapSmall,
    "--row-padding-y": metrics.rowPaddingY,
  };
}

/**
 * The legibility overrides, on top of one density.
 *
 * `default` returns an empty record rather than a copy of the values it would overwrite: an empty
 * layer is what keeps `scaleVariables(density)` byte-identical to the record that shipped, and
 * therefore keeps every phone that has not opted in on the same pixels.
 */
export function legibilityVariables(
  legibility: Legibility,
  density: Density = DEFAULT_DENSITY,
): Readonly<Record<string, string>> {
  if (legibility === DEFAULT_LEGIBILITY) return {};

  const metrics = LEGIBILITY_SCALE[legibility];
  const base = DENSITY_SCALE[density];
  const out: Record<string, string> = {};

  for (const role of TYPE_ROLES) {
    const names = typeVariableFor(role);
    out[names.size] = metrics.type[role].size;
    out[names.lineHeight] = metrics.type[role].lineHeight;
  }

  const add = (value: string, delta: number, floor: number): string =>
    `${Math.max(Number.parseInt(value, 10) + delta, floor)}px`;

  out["--control-height"] = add(
    base.controlHeight,
    metrics.control.controlHeight,
    metrics.controlFloor.controlHeight,
  );
  out["--control-height-sm"] = add(
    base.controlHeightSmall,
    metrics.control.controlHeightSmall,
    metrics.controlFloor.controlHeightSmall,
  );
  out["--control-padding-x"] = add(base.controlPaddingX, metrics.control.controlPaddingX, 0);
  out["--control-padding-x-sm"] = add(
    base.controlPaddingXSmall,
    metrics.control.controlPaddingXSmall,
    0,
  );
  out["--control-gap"] = add(base.controlGap, metrics.control.controlGap, 0);
  out["--control-gap-sm"] = add(base.controlGapSmall, metrics.control.controlGapSmall, 0);
  out["--row-padding-y"] = add(base.rowPaddingY, metrics.control.rowPaddingY, 0);

  return out;
}

/**
 * The corner steps the apps draw with.
 *
 * `md`, `lg` and `xl` are the three Budget uses — 61, 19 and 16 call sites — and `sm` is here
 * because a chip or an input already reaches for it. The values are Tailwind's
 * (`--radius-sm: .25rem` … `--radius-xl: .75rem`) at the 16px root the apps render at, which is
 * why adopting this record moves no corner.
 */
export const RADIUS_ROLES = ["sm", "md", "lg", "xl"] as const;
export type RadiusRole = (typeof RADIUS_ROLES)[number];

export const RADIUS_SCALE: Readonly<Record<RadiusRole, string>> = {
  sm: "4px",
  md: "6px",
  lg: "8px",
  xl: "12px",
};

/**
 * Elevation, in the two steps the tree draws with.
 *
 * `xl` is the raised step — a menu, a popover, a sticky header — and Budget uses `shadow-xl`
 * eight times; `2xl` is the overlay step, one dialog. Both values are Tailwind's, so a superapp that
 * publishes them renders what shipped, and a preset that wants a different depth changes one
 * record instead of hunting class names in six apps.
 */
export const SHADOW_ROLES = ["xl", "2xl"] as const;
export type ShadowRole = (typeof SHADOW_ROLES)[number];

export const SHADOW_SCALE: Readonly<Record<ShadowRole, string>> = {
  xl: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
  "2xl": "0 25px 50px -12px rgb(0 0 0 / 0.25)",
};

/**
 * Three durations and the one curve, for the transitions Tailwind does not name.
 *
 * `base` is 150ms because that is Tailwind's `--default-transition-duration` and therefore what
 * every `transition-colors` in the primitives already runs at; `fast` and `slow` are the steps
 * around it. `standard` is Tailwind's default timing function, so nothing eases differently
 * until somebody decides it should.
 */
export const DURATIONS = ["fast", "base", "slow"] as const;
export type Duration = (typeof DURATIONS)[number];

export const DURATION_SCALE: Readonly<Record<Duration, string>> = {
  fast: "100ms",
  base: "150ms",
  slow: "240ms",
};

export const EASE_STANDARD = "cubic-bezier(0.4, 0, 0.2, 1)";

/** Every radius step as a custom property. */
export function radiusVariables(): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const role of RADIUS_ROLES) out[`--radius-${role}`] = RADIUS_SCALE[role];
  return out;
}

/** Every elevation as a custom property. */
export function shadowVariables(): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const role of SHADOW_ROLES) out[`--shadow-${role}`] = SHADOW_SCALE[role];
  return out;
}

/** Every duration, plus the one curve, as custom properties. */
export function motionVariables(): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const duration of DURATIONS) out[`--duration-${duration}`] = DURATION_SCALE[duration];
  out["--ease-standard"] = EASE_STANDARD;
  return out;
}

/**
 * The whole second axis as one record: type, density, legibility, radius, elevation and motion.
 *
 * A superapp publishes this once and every utility in a miniapp follows — the same shape as
 * `cssVariables` for colour, and for the same reason: one answer, injected, rather than each
 * view deciding. The layers stay separate functions so a caller that wants radius without
 * density can still ask for it.
 *
 * `legibility` is additive and defaults to off. The legibility layer comes after type and
 * density because it overrides both; leaving it off publishes exactly the record this function
 * published before the axis existed.
 */
export function scaleVariables(
  density: Density,
  legibility: Legibility = DEFAULT_LEGIBILITY,
): Readonly<Record<string, string>> {
  return {
    ...typeVariables(),
    ...densityVariables(density),
    ...legibilityVariables(legibility, density),
    ...radiusVariables(),
    ...shadowVariables(),
    ...motionVariables(),
  };
}

/**
 * Publish the scale on an element.
 *
 * Separate from `applyTheme` rather than folded into it, because the two answer different
 * questions and a call site may reasonably want a theme without touching density. Every
 * primitive reads these with a fallback equal to what shipped, so a document that never calls
 * this renders exactly as it did.
 */
export function applyScale(
  density: Density,
  target: Paintable,
  legibility: Legibility = DEFAULT_LEGIBILITY,
): void {
  for (const [name, value] of Object.entries(scaleVariables(density, legibility))) {
    target.style.setProperty(name, value);
  }
  if (target.dataset !== undefined) {
    target.dataset.density = density;
    target.dataset.legibility = legibility;
  }
}
