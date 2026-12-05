import { type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { SuiteWidgetSize } from "@suite/miniapp/contracts";
import type { ChromeSurface, ChromeTab, ScreenDetail, ScreenPack, ScreenRow, ScreenSummary, ScreenWidget } from "./types.js";
/** What a Screen surface may ask its host to do. */
export interface ScreensActions {
    openScreen(id: string): void;
    setHomeScreen(id: string): void;
    duplicateScreen(id: string): void;
    deleteScreen(id: string, replacementId: string | null): void;
    exportScreen(id: string): void;
    importScreen(): void;
    renameScreen(id: string, name: string): void;
    createScreen(name: string): void;
    addWidget(registryId: string): Promise<boolean>;
    removeWidget(registryId: string): Promise<boolean>;
    moveWidget(registryId: string, direction: "earlier" | "later"): Promise<boolean>;
    resizeWidget(registryId: string, size: string): Promise<boolean>;
    placeWidget(registryId: string, x: number, y: number): Promise<boolean>;
    /** The one-column order on a phone; null puts the tile at the end. */
    reorderWidget(registryId: string, beforeRegistryId: string | null): Promise<boolean>;
    /** Undo the last Screen placement change, within the host's six-second window. */
    undoScreen(): Promise<boolean>;
    /** Open the existing catalogue (Settings → Packs). */
    openCatalogue(): void;
    newTab(): void;
    installPack(): void;
    openPack(id: string): void;
    newDocument(packId: string): void;
}
/** One placement the editor can select, move, resize and remove. A row is one target. */
interface EditTarget {
    readonly registryId: string;
    readonly size: SuiteWidgetSize;
    readonly title: string;
    readonly x?: number;
    readonly y?: number;
    readonly w?: number;
    readonly h?: number;
}
export interface WidgetContext {
    readonly editing: boolean;
    readonly narrow: boolean;
    readonly selectedId: string | null;
    /** The superapp whose chrome this is, for a host-owned widget's source line. */
    readonly hostLabel: string;
    /** Draw one host-owned widget body; the host decides which registry ids it can render. */
    readonly renderHostWidget: (widget: ScreenWidget) => ReactNode;
    readonly actions: ScreensActions;
    /** A committed move or resize is still inside the six-second Undo window. */
    readonly canUndo: boolean;
    select(registryId: string | null): void;
    requestRemove(target: EditTarget): void;
    beginDrag(event: ReactPointerEvent<HTMLElement>, tile: HTMLElement, target: EditTarget): void;
    beginResize(event: ReactPointerEvent<HTMLElement>, tile: HTMLElement, target: EditTarget): void;
    moveByCell(target: EditTarget, dx: number, dy: number): void;
    resizeByStep(target: EditTarget, dw: number, dh: number): void;
    changeSize(target: EditTarget, size: string): void;
    openMoveSheet(target: EditTarget): void;
    undo(): void;
}
export declare function WidgetTile({ widget, context, embedded, rowWeight, }: {
    readonly widget: ScreenWidget;
    readonly context: WidgetContext;
    readonly embedded?: boolean;
    readonly rowWeight?: number;
}): import("react").JSX.Element;
/** One row or carousel. The row is one placement and one edit target. */
export declare function RowTile({ row, context }: {
    readonly row: ScreenRow;
    readonly context: WidgetContext;
}): import("react").JSX.Element;
declare function ScreenRow({ screen, screens, last, actions, }: {
    readonly screen: ScreenSummary;
    readonly screens: readonly ScreenSummary[];
    readonly last: boolean;
    readonly actions: ScreensActions;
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
    /** The superapp whose chrome this is; a host-owned widget's source names it. */
    readonly hostLabel: string;
    /** Draw the widget bodies the host owns; return null/undefined for one it does not. */
    readonly renderHostWidget: (widget: ScreenWidget) => ReactNode;
}
/**
 * The Screen composition: the header, the Screens manager, the add surface and the mosaic.
 *
 * It draws the host's snapshot and calls a callback. Home is a role, not a file name; the
 * host owns the Screen set, the placements and every registry id. Nothing here reads a
 * document or keeps one.
 */
export declare function ScreensSurface({ view, actions, hostLabel, renderHostWidget, }: ScreensSurfaceProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=ScreensSurface.d.ts.map