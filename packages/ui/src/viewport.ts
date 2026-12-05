import { useSyncExternalStore } from "react";

/**
 * The suite's viewport vocabulary.
 *
 * The apps had grown three different answers to "is this narrow?": a Tailwind `md:` here, a
 * `useWideViewport` boolean there, and a literal `matchMedia` in a drawer. That made a layout
 * contract impossible to state once, and it made tablet — the width where the desktop rail no
 * longer fits but a phone stack is still wasteful — something every miniapp guessed at.
 *
 * Three names, one source of truth. A component asks `useViewport()` and compares against the
 * names; a superapp that wants a different width changes `BREAKPOINTS` and the media queries follow.
 *
 * The hook reads `matchMedia` at render time and subscribes to both queries, so resizing the
 * window moves a layout without a listener per component. In jsdom there is no `matchMedia`
 * implementation; a test mocks it, and a document that never provides it falls back to
 * `desktop`, which is the layout every existing desktop test already asserted.
 */
export const BREAKPOINTS = {
  /** At or above this width the layout is a tablet. Below it is a phone. */
  tablet: 768,
  /** At or above this width the layout is a desktop. */
  desktop: 1200,
} as const;

export const VIEWPORT_SIZES = ["phone", "tablet", "desktop"] as const;
export type ViewportSize = (typeof VIEWPORT_SIZES)[number];

/** The media queries behind the names, exported for a superapp that styles outside React. */
export const VIEWPORT_QUERIES = {
  tablet: `(min-width: ${BREAKPOINTS.tablet}px)`,
  desktop: `(min-width: ${BREAKPOINTS.desktop}px)`,
} as const;

/** The name for a pixel width. Pure, so a superapp or a test can ask without a DOM. */
export function viewportFor(width: number): ViewportSize {
  if (width >= BREAKPOINTS.desktop) return "desktop";
  if (width >= BREAKPOINTS.tablet) return "tablet";
  return "phone";
}

function listen(query: MediaQueryList, onChange: () => void): () => void {
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }
  // Safari before 14 and a plain jsdom stub only implement the deprecated pair.
  if (typeof query.addListener === "function") {
    query.addListener(onChange);
    return () => query.removeListener?.(onChange);
  }
  return () => {};
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const queries = [
    window.matchMedia(VIEWPORT_QUERIES.tablet),
    window.matchMedia(VIEWPORT_QUERIES.desktop),
  ];
  const cleanups = queries.map((query) => listen(query, onChange));
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

/** The current viewport, measured from `matchMedia`. */
export function readViewport(): ViewportSize {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "desktop";
  if (window.matchMedia(VIEWPORT_QUERIES.desktop).matches) return "desktop";
  if (window.matchMedia(VIEWPORT_QUERIES.tablet).matches) return "tablet";
  return "phone";
}

/**
 * The named viewport the component is rendering in.
 *
 * `useSyncExternalStore` rather than `useState` plus an effect: the first render already reads
 * the real answer, so a tablet never paints a desktop rail for one frame before correcting
 * itself, and a concurrent render cannot observe two different widths.
 */
export function useViewport(): ViewportSize {
  return useSyncExternalStore(subscribe, readViewport, () => "desktop");
}
