import type { CataloguePackRow, PackRow } from "./types.js";
/** The sentence a refused catalogue entry's disabled action carries. */
export declare function refusalActionLabel(entry: Pick<CataloguePackRow, "refusal">): string;
export declare function formatBytes(bytes: number): string;
/**
 * The pack library, as a presentational surface.
 *
 * It draws the installed rows and the catalogue rows the host hands in and nothing else: the
 * host resolves the highest catalogue version, decides which update a pack may take and owns
 * every install, verification, consent answer and revocation. The component keeps only the
 * search word a person typed and whether a button is busy.
 */
export interface PackLibraryProps {
    readonly packs: readonly PackRow[];
    /** Catalogue rows for ids that are not installed, one row per app id. */
    readonly catalogue: readonly CataloguePackRow[];
    /** Which source the catalogue is showing, in a sentence the host can print. */
    readonly catalogueSource: string;
    readonly query: string;
    readonly onQuery: (query: string) => void;
    readonly onOpenPack: (id: string) => void;
    readonly onInstallPack: (id: string, version: string) => Promise<unknown> | unknown;
    readonly onReaskConsent: (packId: string, capability: string) => void;
    readonly onUninstallPack: (id: string, version: string) => void;
    readonly onAddPack: () => Promise<unknown> | unknown;
    readonly onRotateKey: () => Promise<unknown> | unknown;
    readonly onAddRevocation: () => Promise<unknown> | unknown;
    /** A refusal becomes the host's notice; the surface never invents its own. */
    readonly onError?: (error: unknown) => void;
    /** Increments when the person asks for the pack search; only a Screen passes it. */
    readonly focusSignal?: number;
}
export declare function PackLibrary({ packs, catalogue, catalogueSource, query, onQuery, onOpenPack, onInstallPack, onReaskConsent, onUninstallPack, onAddPack, onRotateKey, onAddRevocation, onError, focusSignal, }: PackLibraryProps): import("react").JSX.Element;
//# sourceMappingURL=PackLibrary.d.ts.map