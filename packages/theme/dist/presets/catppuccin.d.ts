import type { SuiteTheme } from "../theme.js";
/**
 * Catppuccin — the official Mocha and Latte palettes, with the yellow accent.
 *
 * The pastel roles are the canonical Catppuccin values. Where a pastel would fail the
 * package's contrast floors as text or as a mark on a light surface, the role uses the
 * nearest darker Catppuccin tone rather than inventing a hue: Latte's yellow becomes
 * `#a86400` for the focus ring, its green `#2e7d20` for a section mark, and the faint ink is
 * `#53566d` so it still clears 4.5:1 on `surface-strong`.
 *
 * Light maps base → canvas, mantle → surface, crust → surface-sunk and surface0 →
 * surface-strong, so cards keep the same raised/recessed order as every other preset. Dark
 * maps base → canvas, surface0 → surface, crust → surface-sunk and surface1 →
 * surface-strong. Mocha keeps the yellow accent; Latte uses the official mauve, because the
 * Latte yellow is too low-contrast to read as an action on the pale surfaces.
 */
export declare const catppuccin: SuiteTheme;
//# sourceMappingURL=catppuccin.d.ts.map