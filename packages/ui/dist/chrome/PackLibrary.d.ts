import { formatBytes } from "./PackInstallProgress.js";
import type { CataloguePackRow, PackInstallProgress as PackInstallProgressValue, PackRow } from "./types.js";
export { formatBytes };
/**
 * The pack library, as the Ledger.
 *
 * Settings keeps the same card Home draws, in a row density, and the selected app's
 * record beside it. The host owns every row and every action; this surface owns only
 * the search word, the selected app and whether an action is running.
 */
export interface PackLibraryProps {
    readonly packs: readonly PackRow[];
    readonly catalogue: readonly CataloguePackRow[];
    /** The host's whole catalogue is non-empty, even when every id is installed. */
    readonly cataloguePresent: boolean;
    /** Which source the catalogue is showing, in a sentence the host can print. */
    readonly catalogueSource: string;
    readonly refusalLabel?: (entry: CataloguePackRow) => string;
    readonly query: string;
    readonly onQuery: (query: string) => void;
    /** The apps whose tab is open now, so the record can say Open or restart. */
    readonly openPackIds?: readonly string[];
    readonly onOpenPack: (id: string) => void;
    readonly onInstallPack: (id: string, version: string) => Promise<unknown> | unknown;
    readonly onReaskConsent: (packId: string, capability: string) => void;
    readonly onUninstallPack: (id: string, version: string) => void;
    readonly onAddPack: () => Promise<unknown> | unknown;
    readonly onRotateKey: () => Promise<unknown> | unknown;
    readonly onAddRevocation: () => Promise<unknown> | unknown;
    readonly onError?: (error: unknown) => void;
    readonly installProgress?: (packId: string) => PackInstallProgressValue | null;
    readonly focusSignal?: number;
    /** Select this app and put focus on its record. The toast's Details uses it. */
    readonly focusPackId?: string | null;
}
export declare function PackLibrary({ packs, catalogue, cataloguePresent, catalogueSource, refusalLabel, query, onQuery, openPackIds, onOpenPack, onInstallPack, onReaskConsent, onUninstallPack, onAddPack, onRotateKey, onAddRevocation, onError, installProgress, focusSignal, focusPackId, }: PackLibraryProps): import("react").JSX.Element;
//# sourceMappingURL=PackLibrary.d.ts.map