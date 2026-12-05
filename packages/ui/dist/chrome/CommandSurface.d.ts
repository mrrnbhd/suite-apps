import type { CommandOutcome } from "@suite/miniapp/contracts";
import type { CommandInvokeResult, CommandListingView, CommandMode, CommandRow, CommandScopeView, CommandSearchHit, CommandSearchView } from "./types.js";
/** Everything the surface draws. Only what a person typed or which row is chosen is here. */
export interface CommandSurfaceState {
    readonly mode: CommandMode;
    readonly appId: string;
    readonly scopeId: string;
    readonly query: string;
    readonly listing: CommandListingView;
    readonly itemsView: CommandScopeView | null;
    readonly searchView: CommandSearchView | null;
    readonly chosen: number;
    readonly message: string | null;
}
/**
 * What the Command Surface asks its host for.
 *
 * The host owns discovery, consent, ranking, recency and every provider call. The surface
 * draws the answer and calls back; it never reaches a pack and never indexes content.
 */
export interface CommandSurfaceSource {
    list(query: string, mode: CommandMode, packId: string | null, scope: string): Promise<CommandListingView | undefined>;
    search(query: string, scope: string): Promise<CommandSearchView | undefined>;
    items(packId: string, scopeId: string, limit: number): Promise<CommandScopeView | undefined>;
    /** Invoke one command. The host decides the arguments, including an app's own quick capture. */
    invoke(command: CommandRow, query: string): Promise<CommandInvokeResult>;
    capture(packId: string, scopeId: string, text: string): Promise<CommandOutcome | undefined>;
    openItem(packId: string, scopeId: string, itemId: string): Promise<CommandOutcome | undefined>;
    /** Open one search hit through the link its pack supplied. */
    openHit(hit: CommandSearchHit): Promise<unknown>;
    clearRecents(): Promise<CommandListingView | undefined>;
}
export interface CommandSurfaceViewProps {
    readonly open: boolean;
    readonly state: CommandSurfaceState;
    readonly input: {
        readonly current: HTMLInputElement | null;
    };
    readonly onMode: (mode: CommandMode) => void;
    readonly onApp: (appId: string) => void;
    readonly onScope: (scopeId: string) => void;
    readonly onQuery: (query: string) => void;
    readonly onClose: () => void;
    readonly onArrow: (step: 1 | -1) => void;
    readonly onActivate: (index: number) => void;
    readonly onInvoke: () => void;
    readonly onOpenItem: (itemId: string) => void;
    readonly onClearRecents: () => void;
}
/**
 * The Command Surface as it draws.
 *
 * One input with Capture, Command and Search modes over the host's own listing, the
 * pack-declared commands and scopes, and the open packs' search providers. Nothing here
 * indexes content or reaches a pack.
 */
export declare function CommandSurfaceView({ open, state, input, onMode, onApp, onScope, onQuery, onClose, onArrow, onActivate, onInvoke, onOpenItem, onClearRecents, }: CommandSurfaceViewProps): import("react").JSX.Element;
export interface CommandSurfaceProps {
    readonly open: boolean;
    /** The active pack tab, so opening starts on that app; null starts on All apps. */
    readonly activePackId: string | null;
    readonly source: CommandSurfaceSource;
    readonly onClose: () => void;
}
/** The stateful half: it owns what was typed, asks the host and invokes. */
export declare function CommandSurface({ open, activePackId, source, onClose }: CommandSurfaceProps): import("react").JSX.Element;
//# sourceMappingURL=CommandSurface.d.ts.map