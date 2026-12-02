import { type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { ChromeSurface, ChromeTab, ScreenDetail, ScreenPack, ScreenSummary, ScreenWidget } from "./types.js";
/**
 * What a Screen surface may ask its host to do.
 *
 * Every entry is a callback into the host, which owns the Screen set, the placements, the
 * registry and every document. The surface itself keeps only the edit toggles and the word
 * a person typed.
 */
export interface ScreensActions {
    openScreen(id: string): void;
    setHomeScreen(id: string): void;
    duplicateScreen(id: string): void;
    deleteScreen(id: string, replacementId: string | null): void;
    exportScreen(id: string): void;
    importScreen(): void;
    renameScreen(id: string, name: string): void;
    createScreen(name: string): void;
    addWidget(registryId: string): void;
    removeWidget(registryId: string): void;
    moveWidget(registryId: string, direction: "earlier" | "later"): void;
    resizeWidget(registryId: string, size: string): void;
    placeWidget(registryId: string, x: number, y: number): void;
    newTab(): void;
    installPack(): void;
    openPack(id: string): void;
    newDocument(packId: string): void;
}
export interface WidgetContext {
    readonly editing: boolean;
    readonly narrow: boolean;
    readonly pendingRemove: string | null;
    /** The superapp whose chrome this is, for a host-owned widget's source pill. */
    readonly hostLabel: string;
    /** Draw one host-owned widget body; the host decides which registry ids it can render. */
    readonly renderHostWidget: (widget: ScreenWidget) => ReactNode;
    readonly actions: ScreensActions;
    requestRemove(registryId: string): void;
    beginDrag(event: ReactPointerEvent<HTMLElement>, tile: HTMLElement, widget: ScreenWidget): void;
    beginResize(event: ReactPointerEvent<HTMLElement>, tile: HTMLElement, widget: ScreenWidget): void;
}
export declare function WidgetTile({ widget, index, total, context, embedded, rowWeight, }: {
    readonly widget: ScreenWidget;
    readonly index: number;
    readonly total: number;
    readonly context: WidgetContext;
    readonly embedded?: boolean;
    readonly rowWeight?: number;
}): import("react").JSX.Element;
export declare function ScreensPanel({ screens, screenManagerNote, managing, newName, setName, newNameInput, actions, create, }: {
    readonly screens: readonly ScreenSummary[];
    readonly screenManagerNote: string | null;
    readonly managing: boolean;
    readonly newName: string;
    readonly setName: (name: string) => void;
    readonly newNameInput: {
        readonly current: HTMLInputElement | null;
    };
    readonly actions: ScreensActions;
    readonly create: () => void;
}): import("react").JSX.Element;
/** What the host paints: the tab set, the Screens and the one shared notice. */
export interface ScreensSurfaceView {
    readonly tabs: readonly ChromeTab[];
    readonly activeTabId: string | null;
    readonly surface: ChromeSurface;
    /** The first-run wizard replaces the whole chrome; a Screen waits behind it. */
    readonly firstRun: boolean;
    readonly screens: readonly ScreenDetail[];
    /** Every Screen on this device, for the manager. */
    readonly screenList: readonly ScreenSummary[];
    readonly homeScreenId: string;
    /** A manager refusal or note, such as deleting the last Screen. */
    readonly screenManagerNote: string | null;
    readonly notice: string | null;
    readonly reminderStatus: string | null;
    readonly packs: readonly ScreenPack[];
    /** Increments when the picker's New screen asks for the Screens manager. */
    readonly compose: number;
}
export interface ScreensSurfaceProps {
    readonly view: ScreensSurfaceView;
    readonly actions: ScreensActions;
    /** The superapp whose chrome this is; a host-owned widget's source pill names it. */
    readonly hostLabel: string;
    /** Draw the widget bodies the host owns; return null/undefined for one it does not. */
    readonly renderHostWidget: (widget: ScreenWidget) => ReactNode;
}
/**
 * The Screen composition: the header, the Screens manager, the edit surface and the
 * widget grid.
 *
 * It draws the host's snapshot and calls a callback. Home is a role, not a file name; the
 * host owns the Screen set, the placements and every registry id. Nothing here reads a
 * document or keeps one.
 */
export declare function ScreensSurface({ view, actions, hostLabel, renderHostWidget, }: ScreensSurfaceProps): import("react").JSX.Element;
//# sourceMappingURL=ScreensSurface.d.ts.map