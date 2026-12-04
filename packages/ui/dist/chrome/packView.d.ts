import type { PackStatus } from "./PackCard.js";
import type { CataloguePackRow, PackRow } from "./types.js";
/**
 * One app, merged from the installed list and the catalogue list.
 *
 * Home, the catalogue and Settings → Packs all read this shape. The installed row wins
 * because it is the app a person already has; a catalogue entry for the same id fills in
 * the description, the archive size and a refusal without drawing a second card.
 */
export interface PackAppView {
    readonly id: string;
    readonly name: string;
    readonly description: string | null;
    readonly version: string;
    readonly status: PackStatus;
    readonly installed: PackRow | null;
    readonly catalogue: CataloguePackRow | null;
    readonly update: string | null;
    /** A tab is showing this app right now. */
    readonly open: boolean;
    readonly installable: boolean;
    readonly refusal: string | null;
    readonly capabilities: readonly string[];
    readonly publisher: PackRow["publisher"];
    readonly sizeBytes: number;
    readonly denials: readonly PackRow["denials"][number][];
}
/** Merge the two host lists into one row per app. */
export declare function packApps(packs: readonly PackRow[], catalogue: readonly CataloguePackRow[], openPackIds?: readonly string[]): readonly PackAppView[];
export declare function matchesPackQuery(app: PackAppView, query: string): boolean;
/** One sentence for the record header and the `State` row. */
export declare function packStatusSentence(app: PackAppView): string;
//# sourceMappingURL=packView.d.ts.map