import type { ReactNode } from "react";
import { cx } from "../cx.js";

/**
 * The first-party app marks, drawn from the artwork each app already ships.
 *
 * The four files under each miniapp's `assets/icon.svg` are the official artwork.
 * Their shapes are copied here rather than loaded as an image because an
 * `<img>` is a separate document: it cannot inherit `currentColor`, and a white
 * glyph on a light page is nothing. Drawing the path in the shared tile means
 * one file's shape works in every preset and both modes.
 *
 * Help paints an opaque square of its own. The square is the tile, so the mark
 * uses Help's headset on the same themed tile as the other three instead of
 * stacking one background inside another. The files themselves are untouched.
 *
 * `miniappMarks.test.tsx` reads the four `icon.svg` files and fails if a path here
 * drifts from the artwork a person sees in the app's window.
 */
export type MiniappMarkSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface MiniappMarkArtwork {
  readonly viewBox: string;
  readonly paths: readonly string[];
}

export const MINIAPP_MARK_ARTWORK: Readonly<Record<string, MiniappMarkArtwork>> = {
  canvas: {
    viewBox: "0 0 24 24",
    paths: [
      "M10 3H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1M9 9H5V5h4zm11 4h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1m-1 6h-4v-4h4zM17 3c-2.206 0-4 1.794-4 4s1.794 4 4 4s4-1.794 4-4s-1.794-4-4-4m0 6c-1.103 0-2-.897-2-2s.897-2 2-2s2 .897 2 2s-.897 2-2 2M7 13c-2.206 0-4 1.794-4 4s1.794 4 4 4s4-1.794 4-4s-1.794-4-4-4m0 6c-1.103 0-2-.897-2-2s.897-2 2-2s2 .897 2 2s-.897 2-2 2",
    ],
  },
  planner: {
    viewBox: "0 0 36 36",
    paths: [
      "M10 18c0-1.3-.8-2.4-2-2.8v-3.4c1.2-.4 2-1.5 2-2.8c0-1.7-1.3-3-3-3S4 7.3 4 9c0 1.3.8 2.4 2 2.8v3.4c-1.2.4-2 1.5-2 2.8s.8 2.4 2 2.8v3.4c-1.2.4-2 1.5-2 2.8c0 1.7 1.3 3 3 3s3-1.3 3-3c0-1.3-.8-2.4-2-2.8v-3.4c1.2-.4 2-1.5 2-2.8m21-8H15c-.6 0-1-.4-1-1s.4-1 1-1h16c.6 0 1 .4 1 1s-.4 1-1 1m0 9H15c-.6 0-1-.4-1-1s.4-1 1-1h16c.6 0 1 .4 1 1s-.4 1-1 1m0 9H15c-.6 0-1-.4-1-1s.4-1 1-1h16c.6 0 1 .4 1 1s-.4 1-1 1",
    ],
  },
  budget: {
    viewBox: "0 0 32 32",
    paths: [
      "M13 11h7v2h-7z",
      "M29 13h-2.02A5.78 5.78 0 0 0 25 8.852V5a1 1 0 0 0-1.6-.8L19.667 7H15c-5.51 0-9.463 3.241-9.948 8H5a1 1 0 0 1-1-1v-2H2v2a3.003 3.003 0 0 0 3 3h.07A9.17 9.17 0 0 0 9 23.557V27a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-2h3v2a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-3.363A5.1 5.1 0 0 0 26.819 20H29a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1m-1 5h-2.876c-.305 2.753-.823 3.485-3.124 4.315V26h-2v-3h-7v3h-2v-3.622A7.01 7.01 0 0 1 7 16c0-4.835 4.018-7 8-7h5.334L23 7v2.776c2.418 1.86 1.913 3.186 2.018 5.224H28Z",
    ],
  },
  help: {
    viewBox: "0 0 24 24",
    paths: [
      "M12 22c5.51 0 10-4.49 10-10S17.51 2 12 2S2 6.49 2 12s4.49 10 10 10m-4.9-3.69l2.51-2.51c.69.44 1.51.7 2.39.7s1.69-.26 2.39-.7l2.51 2.51C15.54 19.36 13.85 20 12 20s-3.54-.63-4.9-1.69m2.97-7.88l.35-.35c.43-.35.97-.57 1.57-.57s1.14.22 1.57.57l.35.35c.35.43.57.97.57 1.57s-.22 1.14-.57 1.57l-.35.35c-.43.35-.97.57-1.57.57s-1.14-.22-1.57-.57l-.35-.35c-.35-.43-.57-.97-.57-1.57s.22-1.14.57-1.57m8.24 6.47l-2.51-2.51c.44-.69.7-1.51.7-2.39s-.26-1.69-.7-2.39l2.51-2.51C19.36 8.46 20 10.15 20 12s-.63 3.54-1.69 4.9M16.9 5.69L14.39 8.2c-.69-.44-1.51-.7-2.39-.7s-1.69.26-2.39.7L7.1 5.69C8.46 4.64 10.15 4 12 4s3.54.63 4.9 1.69M5.69 7.1L8.2 9.61c-.44.69-.7 1.51-.7 2.39s.26 1.69.7 2.39L5.69 16.9C4.64 15.54 4 13.85 4 12s.63-3.54 1.69-4.9",
    ],
  },
};

const SIZES: Readonly<Record<MiniappMarkSize, { readonly tile: string; readonly inset: string }>> =
  {
    xs: { tile: "h-4 w-4 rounded-sm", inset: "h-3 w-3" },
    sm: { tile: "h-6 w-6 rounded-md", inset: "h-4 w-4" },
    md: { tile: "h-8 w-8 rounded-lg", inset: "h-5 w-5" },
    lg: { tile: "h-10 w-10 rounded-lg", inset: "h-6 w-6" },
    /** The launcher shelf. The glyph keeps the official artwork's proportions. */
    xl: { tile: "h-12 w-12 rounded-xl", inset: "h-7 w-7" },
  };

export interface MiniappMarkProps {
  /** The app id the mark belongs to. An unknown app draws nothing. */
  readonly id: string;
  readonly size?: MiniappMarkSize;
  readonly className?: string;
}

/** Whether the shared package has official artwork for an app id. */
export function hasMiniappMark(id: string): boolean {
  return Object.hasOwn(MINIAPP_MARK_ARTWORK, id);
}

/**
 * One app's mark on the suite tile.
 *
 * The tile is `--accent` and the glyph `--on-accent`, the pair the contrast gate
 * holds to 4.5:1 in every preset and both modes. The name is always beside the
 * mark, so the drawing is decorative and the tile is hidden from assistive tech.
 */
export function MiniappMark({ id, size = "sm", className }: MiniappMarkProps): ReactNode {
  const artwork = MINIAPP_MARK_ARTWORK[id];
  if (artwork === undefined) return null;
  const { tile, inset } = SIZES[size];

  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex shrink-0 items-center justify-center",
        tile,
        "bg-[var(--accent)] text-[var(--on-accent)]",
        className,
      )}
    >
      <svg
        viewBox={artwork.viewBox}
        className={inset}
        fill="currentColor"
        focusable="false"
        aria-hidden="true"
      >
        {artwork.paths.map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
    </span>
  );
}
