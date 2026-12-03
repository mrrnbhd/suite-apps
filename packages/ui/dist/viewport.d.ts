/**
 * The suite's viewport vocabulary.
 *
 * The apps had grown three different answers to "is this narrow?": a Tailwind `md:` here, a
 * `useWideViewport` boolean there, and a literal `matchMedia` in a drawer. That made a layout
 * contract impossible to state once, and it made tablet — the width where the desktop rail no
 * longer fits but a phone stack is still wasteful — something every pack guessed at.
 *
 * Three names, one source of truth. A component asks `useViewport()` and compares against the
 * names; a host that wants a different width changes `BREAKPOINTS` and the media queries follow.
 *
 * The hook reads `matchMedia` at render time and subscribes to both queries, so resizing the
 * window moves a layout without a listener per component. In jsdom there is no `matchMedia`
 * implementation; a test mocks it, and a document that never provides it falls back to
 * `desktop`, which is the layout every existing desktop test already asserted.
 */
export declare const BREAKPOINTS: {
    /** At or above this width the layout is a tablet. Below it is a phone. */
    readonly tablet: 768;
    /** At or above this width the layout is a desktop. */
    readonly desktop: 1200;
};
export declare const VIEWPORT_SIZES: readonly ["phone", "tablet", "desktop"];
export type ViewportSize = (typeof VIEWPORT_SIZES)[number];
/** The media queries behind the names, exported for a host that styles outside React. */
export declare const VIEWPORT_QUERIES: {
    readonly tablet: "(min-width: 768px)";
    readonly desktop: "(min-width: 1200px)";
};
/** The name for a pixel width. Pure, so a host or a test can ask without a DOM. */
export declare function viewportFor(width: number): ViewportSize;
/** The current viewport, measured from `matchMedia`. */
export declare function readViewport(): ViewportSize;
/**
 * The named viewport the component is rendering in.
 *
 * `useSyncExternalStore` rather than `useState` plus an effect: the first render already reads
 * the real answer, so a tablet never paints a desktop rail for one frame before correcting
 * itself, and a concurrent render cannot observe two different widths.
 */
export declare function useViewport(): ViewportSize;
//# sourceMappingURL=viewport.d.ts.map