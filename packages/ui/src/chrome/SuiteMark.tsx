import type { ReactNode } from "react";
import { cx } from "../cx.js";
import { SUITE_MARK_PATH, SUITE_MARK_VIEW_BOX } from "./suiteMarkData.js";

/**
 * The Suite mark: the product's own tile and monogram.
 *
 * It is the same drawing as the window and desktop icon — the icon a person clicks to start
 * the superapp — so the app cannot introduce a second identity inside its own window. The tile
 * and ink are the theme package's fixed `--suite-mark-*` pair rather than `--accent` and
 * `--on-accent`: the mark has to look the same in every preset because the icon beside it in
 * the dock does, and a preset may not recolour it.
 *
 * The icon's glyph is 57.4% of its tile on a ~23% corner radius, and the dark tile is
 * `#16161a`. Sizes use the published radius steps, which track that closely at bar size; the
 * glyph keeps its own aspect ratio inside the tile.
 */
export type SuiteMarkSize = "sm" | "md" | "lg";

export interface SuiteMarkProps {
  /** The tile's own size. The bar uses the middle step, which matches an app mark. */
  readonly size?: SuiteMarkSize;
  /**
   * The accessible name. Omitted, the mark is decoration — which is right beside the
   * wordmark, the usual case.
   */
  readonly label?: string;
}

const SIZES: Record<SuiteMarkSize, { tile: string; radius: string }> = {
  sm: { tile: "h-6 w-6", radius: "rounded-sm" },
  md: { tile: "h-7 w-7", radius: "rounded-md" },
  lg: { tile: "h-12 w-12", radius: "rounded-xl" },
};

export function SuiteMark({ size = "md", label }: SuiteMarkProps): ReactNode {
  const { tile, radius } = SIZES[size];
  const named = label !== undefined;

  return (
    <span
      data-testid="suite-mark"
      className={cx(
        "inline-flex shrink-0 items-center justify-center",
        tile,
        radius,
        "bg-[var(--suite-mark-tile)] text-[var(--suite-mark-ink)]",
      )}
      {...(named ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <svg
        viewBox={SUITE_MARK_VIEW_BOX}
        className="h-[57.4%] w-full"
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
      >
        <path d={SUITE_MARK_PATH} />
      </svg>
    </span>
  );
}
