import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { Button } from "./Button.js";
import { cx } from "./cx.js";
import { Drawer } from "./Drawer.js";
import { IconButton } from "./IconButton.js";
import { EDGE, INK, SURFACE } from "./tokens.js";
import { useViewport } from "./viewport.js";
const RAIL_NAVIGATION = "shrink-0 overflow-y-auto border-r px-[var(--control-padding-x,0.75rem)] py-2 w-[var(--shell-nav-width,14rem)]";
const STACKED_NAVIGATION = "shrink-0 overflow-y-auto border-b px-[var(--control-padding-x,0.75rem)] py-2";
const DRAWER_NAVIGATION = "px-[var(--control-padding-x,0.75rem)] py-2";
export function AppShell({ title, header, leading, actions, navigation, navigationLabel = "Navigation", navigationClassName, navigationMode = "auto", navigationOpen, onNavigationOpenChange, navigationTriggerPlacement = "strip", className, children, ...props }) {
    const viewport = useViewport();
    const mode = navigationMode === "auto"
        ? viewport === "desktop"
            ? "rail"
            : viewport === "tablet"
                ? "drawer"
                : "stacked"
        : navigationMode;
    const hasNavigation = navigation !== undefined;
    const drawer = hasNavigation && mode === "drawer";
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const open = navigationOpen ?? uncontrolledOpen;
    function changeOpen(next) {
        if (navigationOpen === undefined)
            setUncontrolledOpen(next);
        onNavigationOpenChange?.(next);
    }
    // A window that grows past the drawer breakpoint must not leave the drawer floating over the
    // rail it has just replaced.
    useEffect(() => {
        if (!drawer && uncontrolledOpen)
            setUncontrolledOpen(false);
    }, [drawer, uncontrolledOpen]);
    const trigger = drawer ? (_jsxs(Button, { variant: "ghost", size: "sm", "aria-label": `Open ${navigationLabel.toLowerCase()}`, onClick: () => changeOpen(true), children: [_jsxs("span", { "aria-hidden": "true", className: "flex w-4 flex-col gap-[3px]", children: [_jsx("span", { className: "h-px w-full bg-[var(--ink-muted)]" }), _jsx("span", { className: "h-px w-full bg-[var(--ink-muted)]" }), _jsx("span", { className: "h-px w-full bg-[var(--ink-muted)]" })] }), _jsx("span", { children: navigationLabel })] })) : null;
    return (_jsxs("div", { "data-has-navigation": hasNavigation ? "true" : undefined, "data-has-header": header === undefined ? undefined : "custom", "data-navigation-mode": hasNavigation ? mode : undefined, className: cx("flex h-full min-h-0 flex-col", SURFACE.canvas, INK.base, className), ...props, children: [header === undefined ? (_jsxs("header", { className: cx("flex shrink-0 items-center gap-[var(--control-gap,0.5rem)] border-b px-5 py-3", SURFACE.base, EDGE.hairline), children: [trigger === null && leading === undefined ? null : (_jsxs("div", { className: "flex shrink-0 items-center gap-2", children: [trigger, leading] })), _jsx("h1", { className: "min-w-0 flex-1 truncate text-[length:var(--text-title,15px)] font-semibold", children: title }), actions === undefined ? null : (_jsx("div", { className: "flex shrink-0 items-center gap-2", children: actions }))] })) : (header), header !== undefined && trigger !== null && navigationTriggerPlacement !== "none" ? (_jsx("div", { className: cx("flex shrink-0 items-center border-b px-3 py-2", SURFACE.base, EDGE.hairline), children: trigger })) : null, _jsxs("div", { className: cx("flex min-h-0 flex-1", mode === "stacked" ? "flex-col" : "flex-row"), children: [hasNavigation && mode === "rail" ? (_jsx("nav", { "aria-label": navigationLabel, className: cx(RAIL_NAVIGATION, EDGE.hairline, navigationClassName), children: navigation })) : null, hasNavigation && mode === "stacked" ? (_jsx("nav", { "aria-label": navigationLabel, className: cx(STACKED_NAVIGATION, EDGE.hairline, navigationClassName), children: navigation })) : null, _jsx("main", { className: "min-h-0 flex-1 overflow-y-auto", children: children })] }), drawer ? (_jsx(Drawer, { open: open, onClose: () => changeOpen(false), label: navigationLabel, header: _jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("span", { className: "text-[length:var(--text-label,12px)] font-semibold", children: navigationLabel }), _jsx(IconButton, { label: `Close ${navigationLabel.toLowerCase()}`, size: "sm", onClick: () => changeOpen(false), children: _jsx("span", { "aria-hidden": "true", children: "\u00D7" }) })] }), children: _jsx("nav", { "aria-label": navigationLabel, className: cx(DRAWER_NAVIGATION, navigationClassName), children: navigation }) })) : null] }));
}
//# sourceMappingURL=AppShell.js.map