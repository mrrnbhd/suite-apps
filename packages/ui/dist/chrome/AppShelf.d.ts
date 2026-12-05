import type { ReactNode } from "react";
import type { PackRow } from "./types.js";
/**
 * The launcher shelf.
 *
 * Home's first tile is host content: the installed apps, one official mark each, and
 * the way to the catalogue. It is not a second library. The catalogue, the preview and
 * the install record stay in Settings → Packs and the Command Surface; the shelf only
 * opens an app and offers Add apps.
 *
 * Every action is a callback into the host. This component never reads a store, a
 * document or a pack. A known app always draws its official mark; an app this build has
 * no artwork for falls back to its initial, which is the one letter tile that is honest.
 */
export interface AppShelfProps {
    /** Installed apps, in the host's order. */
    readonly packs: readonly PackRow[];
    /** Open an installed app. */
    readonly onOpen: (id: string) => void;
    /** Open the existing catalogue in Settings → Packs. */
    readonly onAddApps: () => void;
    /** Choose a `.suiteminiapp` the device already holds, when the host offers it. */
    readonly onAddPack?: () => Promise<unknown> | unknown;
    readonly onError?: (error: unknown) => void;
    readonly "data-testid"?: string;
}
export declare function AppShelf({ packs, onOpen, onAddApps, onAddPack, onError, "data-testid": testId, }: AppShelfProps): ReactNode;
//# sourceMappingURL=AppShelf.d.ts.map