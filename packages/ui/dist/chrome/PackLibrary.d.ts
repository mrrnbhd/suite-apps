import { formatBytes } from "./PackInstallProgress.js";
import type { CataloguePackRow, PackInstallProgress as PackInstallProgressValue, PackRow } from "./types.js";
export { formatBytes };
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
    /**
     * The host's whole catalogue is non-empty.
     *
     * `catalogue` is already filtered to uninstalled ids, so it can be empty on a device
     * that installed everything. The empty-catalogue sentence follows the source, not the
     * filtered rows.
     */
    readonly cataloguePresent: boolean;
    /** Which source the catalogue is showing, in a sentence the host can print. */
    readonly catalogueSource: string;
    /**
     * The sentence a refused entry's disabled action carries.
     *
     * Host copy: a refusal can name a newer host build, a trust store or a platform the host
     * does not serve, and only the host knows which. The surface's fallback is neutral.
     */
    readonly refusalLabel?: (entry: CataloguePackRow) => string;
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
    /** The stage a pack install is at, by id; absent when that pack is not installing. */
    readonly installProgress?: (packId: string) => PackInstallProgressValue | null;
    /** Increments when the person asks for the pack search; only a Screen passes it. */
    readonly focusSignal?: number;
}
export declare function PackLibrary({ packs, catalogue, cataloguePresent, catalogueSource, refusalLabel, query, onQuery, onOpenPack, onInstallPack, onReaskConsent, onUninstallPack, onAddPack, onRotateKey, onAddRevocation, onError, installProgress, focusSignal, }: PackLibraryProps): import("react").JSX.Element;
//# sourceMappingURL=PackLibrary.d.ts.map