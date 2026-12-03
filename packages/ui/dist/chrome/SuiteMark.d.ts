import type { ReactNode } from "react";
/**
 * The Suite mark: the product's own tile and monogram.
 *
 * It is the same drawing as the window and desktop icon — the icon a person clicks to start
 * the host — so the app cannot introduce a second identity inside its own window. The tile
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
export declare function SuiteMark({ size, label }: SuiteMarkProps): ReactNode;
//# sourceMappingURL=SuiteMark.d.ts.map