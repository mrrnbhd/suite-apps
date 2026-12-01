import { useViewport, type ViewportSize } from "@suite/ui";
import { useLayoutEffect } from "react";

/**
 * The one place Canvas reads the shared viewport vocabulary.
 *
 * `@suite/ui` names three widths — phone, tablet, desktop — and Canvas had been guessing with
 * `@media (max-width: 640px)`, `720px` and `900px` of its own. That made a fourth and fifth
 * breakpoint by accident, and the tablet band between the phone sheet and the desktop overlay had
 * no answer at all. This module turns the shared name into the two surface shapes Canvas has:
 *
 * - `overlay` is the floating panel the desktop has always drawn, anchored above the dock.
 * - `side` is the tablet arrangement: the library and the inspector become full-height panels on
 *   the window's edges, so the board keeps a stage between them instead of a sheet over it.
 *
 * The phone keeps its own CSS sheet (`styles/mobile.css`) unchanged: this shape is only consulted
 * where the panel is rendered, and the phone stylesheet is still what lays it out.
 *
 * The decision is a value, not a media query, so React and CSS cannot disagree. `useViewport`
 * publishes the name onto `<html>` as `data-viewport`; `styles/tablet.css` keys off that attribute,
 * which is why the two cannot drift into different breakpoints.
 */
export type CanvasSurfaceShape = "overlay" | "side";

/** The panel shape for one shared viewport name. Pure, so a test can ask without a DOM. */
export function surfaceShapeFor(viewport: ViewportSize): CanvasSurfaceShape {
  return viewport === "tablet" ? "side" : "overlay";
}

export interface CanvasSurface {
  readonly viewport: ViewportSize;
  readonly shape: CanvasSurfaceShape;
}

/** The current viewport and the shape its panels take. */
export function useSurfaceLayout(): CanvasSurface {
  const viewport = useViewport();
  return { viewport, shape: surfaceShapeFor(viewport) };
}

/**
 * Publish the shared viewport name on the document root.
 *
 * Called once, by the shell, so every portalled panel — the library, the inspector, a menu —
 * answers to the same attribute. A component that removed it on unmount would take the CSS away
 * from the others, so only the shell owns it and the shell lives for the page's whole life.
 *
 * A layout effect rather than an effect: the tablet sheet must be in place before the first paint,
 * or a tablet paints one frame of the desktop panel position and then jumps to the edge.
 */
export function useViewportAttribute(): ViewportSize {
  const viewport = useViewport();
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.viewport;
    root.dataset.viewport = viewport;
    return () => {
      if (previous === undefined) delete root.dataset.viewport;
      else root.dataset.viewport = previous;
    };
  }, [viewport]);
  return viewport;
}
