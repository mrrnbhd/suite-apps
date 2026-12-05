import type { MenuSlotAction } from "@suite/miniapp/contracts";
import { type ReactNode } from "react";
import type { PackMenuControl } from "./PackMenuSlots.js";
/**
 * The host's tab strip on the shared `MenuBar`.
 *
 * Every host draws the same question: which surfaces are open, which one is in front, and how do
 * I open another. The strip owns that question and nothing else: the host keeps the tab list, the
 * active id and the pack frames, and hands them in. It is the navigation zone of the menu bar, so
 * a pack that draws a `MenuBar` inside its own surface is not asked to draw a second strip.
 *
 * ## Two rows, on purpose
 *
 * One row cannot hold the host's question and the active pack's material without squeezing both.
 * The host's own row keeps the marks, the tabs, search and the window controls; the pack's row is
 * a second, thinner band with the document it is showing and what that document can do. The pack
 * row does not exist when the active surface published nothing — Home costs one row, a document
 * costs two. Each row follows the host's density (`--control-height`) instead of a fixed 44px.
 *
 * A tab is a label button plus a separate close button. They are siblings rather than a button
 * inside a button, so the close control has its own accessible name and does not fire activation.
 * The list follows the tab pattern: one tab stop, arrow keys move and activate, Home/End jump,
 * Delete closes.
 */
export type HostTabKind = "pack" | "screen" | "settings" | "home";
/** A trigger's box, in the host page's viewport. */
export interface HostBarOverlayAnchor {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
/** One open tab as the overlay's switch list draws it. */
export interface HostBarOverlayTab {
    readonly id: string;
    readonly title: string;
    readonly kind: string;
    readonly active: boolean;
}
/** One row of a pack's folded controls, as data the overlay can draw. */
export interface HostBarOverlayFoldRow {
    readonly key: string;
    readonly label: string;
    readonly glyph?: string;
    readonly description?: string;
    readonly role: "command" | "choice" | "toggle";
    readonly checked?: boolean;
    readonly disabled?: boolean;
    readonly disabledReason?: string;
    readonly group?: string;
    readonly action: MenuSlotAction;
}
export interface HostBarOverlayFoldGroup {
    readonly key: string;
    readonly group?: string;
    readonly rows: readonly HostBarOverlayFoldRow[];
}
/**
 * A bar surface a host draws outside its own page.
 *
 * Desk's packs are native views above the chrome page, so its bar cannot portal a menu
 * over them. The bar stays presentational: it hands over the rows it would have drawn and
 * the trigger the host must focus again. Go has no `onOverlay`, so it keeps its inline
 * popovers, which is right for packs that live inside the page.
 */
export type HostBarOverlayRequest = {
    readonly kind: "tab-switch";
    readonly trigger: string;
    readonly anchor: HostBarOverlayAnchor;
    readonly rows: readonly HostBarOverlayTab[];
} | {
    readonly kind: "pack-fold";
    readonly trigger: string;
    readonly anchor: HostBarOverlayAnchor;
    readonly groups: readonly HostBarOverlayFoldGroup[];
};
export interface HostTab {
    readonly id: string;
    readonly title: string;
    readonly kind: HostTabKind;
    /** The app's own mark. The host passes the card icon or an `AppMark`. */
    readonly icon?: ReactNode;
    /** The surface is kept but cannot be drawn by this build; activation shows a placeholder. */
    readonly unavailable?: boolean;
}
export interface HostTabBarProps {
    readonly tabs: readonly HostTab[];
    readonly activeTabId?: string | null;
    readonly onActivate?: (id: string) => void;
    readonly onClose?: (id: string) => void;
    /** A context menu for one tab: the host adds Set as Home and Reload there. */
    readonly onTabMenu?: (id: string) => void;
    readonly onNewTab?: () => void;
    /** The suite mark. Omitted, the bar has no home anchor. */
    readonly mark?: ReactNode;
    readonly onHome?: () => void;
    readonly homeLabel?: string;
    readonly sync?: ReactNode;
    readonly controls?: ReactNode;
    /** A host-owned search trigger, in the bar's search zone. */
    readonly search?: ReactNode;
    readonly onOpenSearch?: () => void;
    readonly searchPlaceholder?: string;
    readonly searchShortcut?: string;
    /**
     * The active pack's zones, from `packMenuZones`.
     *
     * The pack fills its own row under the host's: the context says which document is in
     * front, the navigation says what it is showing, and the actions are what it can do. A
     * pack that published nothing passes no `pack`, so the row is absent rather than empty.
     */
    readonly pack?: {
        readonly context?: ReactNode;
        readonly navigation: ReactNode;
        readonly actions?: ReactNode;
        /**
         * The same material as a model, one entry per navigation control. When present,
         * `HostTabBar` can fold the controls that do not fit into its own `…` menu.
         */
        readonly controls?: readonly PackMenuControl[];
    };
    /**
     * Identifies the active surface, so the pack row can play its entrance again when the
     * person switches to a different pack. Without it the row is reused and only its
     * contents swap, which reads as a flicker rather than a change.
     */
    readonly packKey?: string;
    /**
     * Tells the host when a bar popover that can extend below the bar opens or closes.
     *
     * The switch list and the pack's folded controls are HTML drawn over the page when a
     * host draws them inline. A host with a native pack view uses `onOverlay` instead
     * (Desk); this callback remains for the fallback bar that draws inline because the
     * overlay page is unavailable. A host whose packs live in the page (Go's iframes)
     * omits the callback; the default does nothing.
     */
    readonly onPopoverChange?: (open: boolean) => void;
    /**
     * Draw the bar's menus in the host's overlay instead of this page.
     *
     * When present, the switch list and the pack's folded controls are described to the
     * host rather than portal-rendered here, and the host's overlay owns click-away,
     * Escape and focus return. A host whose packs live in this page omits it.
     */
    readonly onOverlay?: (request: HostBarOverlayRequest) => void;
    /** Which overlay the host currently has open, so a trigger can report `aria-expanded`. */
    readonly overlayOpen?: "tab-switch" | "pack-fold" | "new-tab" | "command" | null;
    readonly "data-testid"?: string;
}
/** The trigger's box in the page's coordinates, or a quiet fallback for a detached node. */
export declare function overlayAnchorOf(node: HTMLElement | null): HostBarOverlayAnchor;
export declare function HostTabBar({ tabs, activeTabId, onActivate, onClose, onTabMenu, onNewTab, mark, onHome, homeLabel, sync, controls, search, onOpenSearch, searchPlaceholder, searchShortcut, pack, packKey, onPopoverChange, onOverlay, overlayOpen, "data-testid": testId, }: HostTabBarProps): ReactNode;
//# sourceMappingURL=HostTabBar.d.ts.map