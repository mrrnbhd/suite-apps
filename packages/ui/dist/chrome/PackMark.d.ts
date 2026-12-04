import type { ReactNode } from "react";
/**
 * The first-party app marks, drawn from the artwork each app already ships.
 *
 * The four files under each pack's `assets/icon.svg` are the official artwork.
 * Their shapes are copied here rather than loaded as an image because an
 * `<img>` is a separate document: it cannot inherit `currentColor`, and a white
 * glyph on a light page is nothing. Drawing the path in the shared tile means
 * one file's shape works in every preset and both modes.
 *
 * Help paints an opaque square of its own. The square is the tile, so the mark
 * uses Help's headset on the same themed tile as the other three instead of
 * stacking one background inside another. The files themselves are untouched.
 *
 * `packMarks.test.tsx` reads the four `icon.svg` files and fails if a path here
 * drifts from the artwork a person sees in the app's window.
 */
export type PackMarkSize = "xs" | "sm" | "md" | "lg" | "xl";
export interface PackMarkArtwork {
    readonly viewBox: string;
    readonly paths: readonly string[];
}
export declare const PACK_MARK_ARTWORK: Readonly<Record<string, PackMarkArtwork>>;
export interface PackMarkProps {
    /** The app id the mark belongs to. An unknown app draws nothing. */
    readonly id: string;
    readonly size?: PackMarkSize;
    readonly className?: string;
}
/** Whether the shared package has official artwork for an app id. */
export declare function hasPackMark(id: string): boolean;
/**
 * One app's mark on the suite tile.
 *
 * The tile is `--accent` and the glyph `--on-accent`, the pair the contrast gate
 * holds to 4.5:1 in every preset and both modes. The name is always beside the
 * mark, so the drawing is decorative and the tile is hidden from assistive tech.
 */
export declare function PackMark({ id, size, className }: PackMarkProps): ReactNode;
//# sourceMappingURL=PackMark.d.ts.map