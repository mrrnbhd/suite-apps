import { type ReactNode } from "react";
import { type PackAppView, packApps } from "./packView.js";
import type { CataloguePackRow, PackInstallProgress as PackInstallProgressValue, PackRow } from "./types.js";
/**
 * Home's one app grid.
 *
 * The widget body used to be the whole pack library, so a person saw an
 * installed list and a catalogue list beside it. Here each app is one tile,
 * whatever state it is in: installed opens it, a newer version offers one
 * update, and an app that is not installed opens its catalogue preview with
 * Install. The technical record lives in Details, reachable from the tile's
 * own menu.
 *
 * The component takes the same rows the library takes and stays host-neutral:
 * it resolves the state, the mark and the copy from an app id, and every
 * install, open and removal is a callback into the host. Desk and Go mount it
 * without teaching either host a pack id.
 */
export type HomeApp = PackAppView;
export declare const homeApps: typeof packApps;
export interface PackHomeGridProps {
    /** Installed apps, from the host, in the host's own order. */
    readonly packs: readonly PackRow[];
    /** Catalogue rows. An entry whose id is also installed never draws a second tile. */
    readonly catalogue: readonly CataloguePackRow[];
    readonly query: string;
    readonly onQuery: (query: string) => void;
    /** The apps whose tab is open right now, so the record can say Open or restart. */
    readonly openPackIds?: readonly string[];
    /** An installed app: launch it. */
    readonly onOpen: (id: string) => void;
    /** Install or update through the host; the version says which. */
    readonly onInstall: (id: string, version: string) => Promise<unknown> | unknown;
    readonly onUninstall: (id: string, version: string) => void;
    readonly onReaskConsent: (packId: string, capability: string) => void;
    /** A sentence for a refused entry's disabled action; the host owns the words. */
    readonly refusalLabel?: (entry: CataloguePackRow) => string;
    /** Choose a `.suiteminiapp` the device already holds. Omitted, no file action is drawn. */
    readonly onAddPack?: () => Promise<unknown> | unknown;
    readonly onError?: (error: unknown) => void;
    /** The stage a pack install is at, by id; absent when that pack is not installing. */
    readonly installProgress?: (packId: string) => PackInstallProgressValue | null;
    /** Increments when the person asks for the app search; only a Screen passes it. */
    readonly focusSignal?: number;
    readonly "data-testid"?: string;
}
export declare function PackHomeGrid({ packs, catalogue, query, onQuery, openPackIds, onOpen, onInstall, onUninstall, onReaskConsent, refusalLabel, onAddPack, onError, installProgress, focusSignal, "data-testid": testId, }: PackHomeGridProps): ReactNode;
//# sourceMappingURL=PackHomeGrid.d.ts.map