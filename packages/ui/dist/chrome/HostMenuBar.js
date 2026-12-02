import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppMark } from "../AppMark.js";
import { IconButton } from "../IconButton.js";
import { SyncPill } from "../menu/SyncPill.js";
import { HostTabBar, overlayAnchorOf, } from "./HostTabBar.js";
import { NewTabPicker, } from "./NewTabPicker.js";
const SEARCH_PLACEHOLDER = "Search or run a command";
const SEARCH_SHORTCUT = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/u.test(navigator.platform)
    ? "Cmd K"
    : "Ctrl K";
const DEFAULT_MARK = (_jsxs("span", { className: "flex items-center gap-2", children: [_jsx(AppMark, { viewBox: "0 0 24 24", paths: ["M12 2 22 12 12 22 2 12z"] }), _jsx("span", { children: "Suite" })] }));
function pickerPacks(data) {
    return (data?.packs ?? []).map((pack) => ({
        id: pack.id,
        name: pack.name,
        unavailable: pack.unavailable,
        ...(pack.description === null ? {} : { description: pack.description }),
        ...(pack.noun === null ? {} : { noun: pack.noun }),
        ...(pack.documents === null
            ? {}
            : {
                documents: pack.documents.map((document) => ({
                    id: document.id,
                    name: document.name,
                    ...(document.openedAt === null ? {} : { openedAt: document.openedAt }),
                })),
            }),
    }));
}
function pickerScreens(data) {
    return (data?.screens ?? []).map((screen) => ({ id: screen.id, name: screen.name }));
}
function pickerOpenDocuments(data) {
    return data?.openDocuments ?? [];
}
/**
 * The host's one bar: the window controls, the tab strip, the pack's row and the new-tab picker.
 *
 * It owns only the picker's open state and the picker data it loaded; the host keeps the tab
 * list, the active id, the relay, the pack's material and every action. A press is a callback
 * into the host, so Desk and Go mount the same bar over their own model.
 */
export function HostMenuBar({ tabs, activeTabId, sync, commandOpen, pack, packKey, openPicker, syncPanelId, mark = DEFAULT_MARK, homeLabel = "Suite Home", onPopoverChange, onOverlay, overlayOpen = null, actions, }) {
    const overlayMode = onOverlay !== undefined;
    const [pickOpen, setPickOpen] = useState(false);
    const [barPopover, setBarPopover] = useState(false);
    const [picker, setPicker] = useState(null);
    const lastOpen = useRef(0);
    /**
     * The bar has two popover owners: the tab strip's own menus and this picker.
     *
     * The host is told about the union, once, so it never has to know which one is up, and
     * the last close is the one that brings its surface back.
     */
    const notifyPopover = useRef(onPopoverChange);
    useEffect(() => {
        notifyPopover.current = onPopoverChange;
    }, [onPopoverChange]);
    const popoverOpen = pickOpen || barPopover;
    useEffect(() => {
        notifyPopover.current?.(popoverOpen);
    }, [popoverOpen]);
    useEffect(() => () => {
        notifyPopover.current?.(false);
    }, []);
    const openPickerView = useCallback(async () => {
        if (onOverlay !== undefined) {
            let data = null;
            try {
                data = await actions.picker.load();
            }
            catch {
                // A host that cannot answer still gets the picker's own Screens and actions.
            }
            onOverlay({
                kind: "new-tab",
                trigger: "new-tab",
                anchor: overlayAnchorOf(document.querySelector('[data-overlay-trigger="new-tab"]')),
                data: data ?? { packs: [], screens: [], openDocuments: [] },
            });
            return;
        }
        setPickOpen(true);
        try {
            setPicker(await actions.picker.load());
        }
        catch {
            // A host that cannot answer still shows the picker's own Screens and actions.
            setPicker(null);
        }
    }, [actions, onOverlay]);
    useEffect(() => {
        if (openPicker === undefined || openPicker === 0 || openPicker === lastOpen.current)
            return;
        lastOpen.current = openPicker;
        void openPickerView();
    }, [openPicker, openPickerView]);
    /**
     * Close the picker before running what was chosen.
     *
     * A close that is only a state update reaches the host a render later, after the action
     * has already activated the tab it opens. A host that hid its pack for the dialog would
     * then restore it with focus still in the bar. Reporting the close first keeps the order
     * the person expects: dialog gone, then the tab they chose comes forward.
     */
    function chooseAction(action) {
        return (...args) => {
            setPickOpen(false);
            notifyPopover.current?.(false);
            action(...args);
        };
    }
    const settingsAction = actions.openSettings;
    return (_jsxs(_Fragment, { children: [_jsx(HostTabBar, { tabs: tabs, activeTabId: activeTabId, onActivate: actions.activate, onClose: actions.close, onTabMenu: actions.tabMenu, onNewTab: overlayMode ? () => void openPickerView() : actions.newTab, mark: mark, onHome: actions.home, homeLabel: homeLabel, ...(pack === undefined ? {} : { pack }), ...(packKey === undefined ? {} : { packKey }), ...(overlayMode ? {} : { onPopoverChange: setBarPopover }), ...(onOverlay === undefined ? {} : { onOverlay }), overlayOpen: overlayOpen, search: _jsxs("button", { type: "button", "data-testid": "command-bar", "data-handbook-region": "command-bar", "data-overlay-trigger": "command", "aria-label": `${SEARCH_PLACEHOLDER} ${SEARCH_SHORTCUT}`, "aria-haspopup": "dialog", "aria-controls": "command-surface", "aria-expanded": overlayMode ? overlayOpen === "command" : commandOpen, "aria-keyshortcuts": "Meta+K Control+K", title: `${SEARCH_PLACEHOLDER} (${SEARCH_SHORTCUT})`, onClick: actions.openCommands, className: "command-bar flex h-7 max-w-sm min-w-[88px] flex-1 items-center gap-1.5 rounded-md border border-[var(--hairline)] bg-[var(--surface-sunk)] px-2 text-[length:var(--text-label,12px)] text-[var(--ink-muted)] transition-colors duration-[var(--duration-base,150ms)] ease-[var(--ease-standard,cubic-bezier(0.4,0,0.2,1))] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)]", children: [_jsxs("svg", { "aria-hidden": "true", viewBox: "0 0 16 16", className: "h-3.5 w-3.5 shrink-0 opacity-70", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: [_jsx("circle", { cx: "7", cy: "7", r: "4.5" }), _jsx("path", { d: "m10.5 10.5 3 3" })] }), _jsx("span", { className: "command-bar__label min-w-0 flex-1 truncate text-left @max-3xl:hidden", children: SEARCH_PLACEHOLDER }), " ", _jsx("kbd", { className: "command-bar__key hidden shrink-0 rounded-sm border border-[var(--hairline)] px-1 py-0.5 text-[length:var(--text-caption,11px)] @min-5xl:inline", children: SEARCH_SHORTCUT })] }), sync: _jsx(SyncPill, { situation: sync.situation, label: sync.label, tooltip: sync.tooltip, "aria-expanded": sync.open, ...(syncPanelId === undefined ? {} : { "aria-controls": syncPanelId }), onClick: (event) => actions.toggleSync(event.currentTarget) }), ...(settingsAction === undefined
                    ? {}
                    : {
                        controls: (_jsx(IconButton, { label: "Settings", onClick: (event) => settingsAction(event.currentTarget), children: "\u2699" })),
                    }) }), overlayMode ? null : (_jsx(NewTabPicker, { open: pickOpen, packs: pickerPacks(picker), screens: pickerScreens(picker), openDocuments: pickerOpenDocuments(picker), onClose: () => setPickOpen(false), onOpenPack: chooseAction(actions.picker.openPack), onOpenDocument: chooseAction(actions.picker.openDocument), onNewDocument: chooseAction(actions.picker.newDocument), onOpenScreen: chooseAction(actions.picker.openScreen), onNewScreen: chooseAction(actions.picker.newScreen), onOpenSettings: chooseAction((section) => actions.settings(section)) }))] }));
}
//# sourceMappingURL=HostMenuBar.js.map