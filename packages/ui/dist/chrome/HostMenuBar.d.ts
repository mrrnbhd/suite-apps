import type { MenuSlotAction } from "@suite/miniapp/contracts";
import { type ReactNode } from "react";
import { type SyncSituation } from "../menu/SyncPill.js";
import { type HostBarOverlayAnchor, type HostBarOverlayRequest, type HostTab, type HostTabBarProps } from "./HostTabBar.js";
/** The relay as the shared pill names it, plus whether its panel is open. */
export interface HostMenuBarSync {
    readonly situation: SyncSituation;
    readonly label: string;
    readonly tooltip: string;
    readonly open: boolean;
}
/** One document a pack lists in the picker. `openedAt` is epoch milliseconds or null. */
export interface HostMenuBarPickerDocument {
    readonly id: string;
    readonly name: string;
    readonly openedAt: number | null;
}
/** A pack in the picker. `documents` is null when the pack declares none. */
export interface HostMenuBarPickerPack {
    readonly id: string;
    readonly name: string;
    readonly description: string | null;
    readonly noun: {
        readonly singular: string;
        readonly plural: string;
    } | null;
    readonly documents: readonly HostMenuBarPickerDocument[] | null;
    readonly unavailable: boolean;
}
/** A Screen in the picker. */
export interface HostMenuBarPickerScreen {
    readonly id: string;
    readonly name: string;
}
/** What the picker asks the host for when it opens. */
export interface HostMenuBarPickerData {
    readonly packs: readonly HostMenuBarPickerPack[];
    readonly screens: readonly HostMenuBarPickerScreen[];
    readonly openDocuments: readonly {
        readonly packId: string;
        readonly documentId: string;
    }[];
}
/**
 * A bar surface the host draws in its own overlay.
 *
 * The two menus are the tab strip's; the picker is this bar's, because the host's
 * new-tab action arrives here as a request. The payload is rows, never a document or a
 * path.
 */
export type HostMenuBarOverlayRequest = HostBarOverlayRequest | {
    readonly kind: "new-tab";
    readonly trigger: string;
    readonly anchor: HostBarOverlayAnchor;
    readonly data: HostMenuBarPickerData;
};
/** Everything the host bar asks its host to do. */
export interface HostMenuBarActions {
    readonly activate: (id: string) => void;
    readonly close: (id: string) => void;
    /** The host's context menu for one tab: Set as Home, Reload, Close. */
    readonly tabMenu: (id: string) => void;
    readonly newTab: () => void;
    readonly home: () => void;
    /** Open the host Settings surface, optionally on one section. */
    readonly settings: (section?: string) => void;
    readonly openCommands: () => void;
    /** The pill hands over its own element so the host can restore focus to it. */
    readonly toggleSync: (trigger: HTMLElement) => void;
    /**
     * Open the host's Settings surface from the bar's own control.
     *
     * Optional on purpose: a host without a Settings surface draws no control rather than a
     * disabled one. This is separate from `settings`, which the picker and the tab menu use
     * to land on one section. The trigger element is handed over so the host can pass it back
     * to the surface and focus returns to this control when Settings closes.
     */
    readonly openSettings?: (trigger: HTMLElement) => void;
    /** Send a press on the pack's zones back to the pack that published them. */
    readonly packMenuAction: (action: MenuSlotAction) => void;
    readonly picker: {
        readonly load: () => Promise<HostMenuBarPickerData>;
        readonly openPack: (id: string) => void;
        readonly openDocument: (packId: string, documentId: string) => void;
        readonly newDocument: (packId: string) => void;
        readonly openScreen: (id: string) => void;
        readonly newScreen: () => void;
    };
}
export interface HostMenuBarProps {
    readonly tabs: readonly HostTab[];
    readonly activeTabId: string | null;
    readonly sync: HostMenuBarSync;
    /** The Command Surface is a host-owned dialog; the trigger reports its state. */
    readonly commandOpen: boolean;
    /** The active pack's published material, or undefined for none. */
    readonly pack?: HostTabBarProps["pack"];
    readonly packKey?: string;
    /** Increments when main asks for the picker; the bar opens it once. */
    readonly openPicker?: number;
    /**
     * The id of the host's sync panel, when it has one.
     *
     * `SyncPill` points at it with `aria-controls`. A host without a sync surface (Go) omits
     * the prop rather than pointing at a Desk DOM id that is not on the page.
     */
    readonly syncPanelId?: string;
    /** The suite mark; the shared default is the Suite icon and wordmark. */
    readonly mark?: ReactNode;
    readonly homeLabel?: string;
    /**
     * Tells the host when a chrome popover that can extend below the bar opens or closes.
     *
     * The picker's dialog and the bar's own menus are HTML drawn over the page when a host
     * draws them inline; such a host hides its native pack while one is up. Desk uses
     * `onOverlay` instead, so this callback is the failed-overlay fallback's signal. The
     * default does nothing, which is right for a host whose packs live inside the page.
     */
    readonly onPopoverChange?: (open: boolean) => void;
    /**
     * Draw the bar's menus and the new-tab picker in the host's overlay.
     *
     * Present on Desk, whose packs are native views above this page. Absent on Go, which
     * keeps the inline popovers because its packs are iframes inside the page.
     */
    readonly onOverlay?: (request: HostMenuBarOverlayRequest) => void;
    /** Which overlay the host currently has open. */
    readonly overlayOpen?: "tab-switch" | "pack-fold" | "new-tab" | "command" | null;
    readonly actions: HostMenuBarActions;
}
/**
 * The host's one bar: the window controls, the tab strip, the pack's row and the new-tab picker.
 *
 * It owns only the picker's open state and the picker data it loaded; the host keeps the tab
 * list, the active id, the relay, the pack's material and every action. A press is a callback
 * into the host, so Desk and Go mount the same bar over their own model.
 */
export declare function HostMenuBar({ tabs, activeTabId, sync, commandOpen, pack, packKey, openPicker, syncPanelId, mark, homeLabel, onPopoverChange, onOverlay, overlayOpen, actions, }: HostMenuBarProps): import("react").JSX.Element;
//# sourceMappingURL=HostMenuBar.d.ts.map