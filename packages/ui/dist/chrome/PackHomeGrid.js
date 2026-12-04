import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState, } from "react";
import { createPortal } from "react-dom";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { Modal } from "../Modal.js";
import { menuKeyDown } from "../menu/menuKeys.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";
import { PackCard } from "./PackCard.js";
import { PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import { PackRecord } from "./PackRecord.js";
import { matchesPackQuery, packApps } from "./packView.js";
export const homeApps = packApps;
function appMark(app, size) {
    return hasPackMark(app.id) ? _jsx(PackMark, { id: app.id, size: size }) : undefined;
}
const MENU_BOX = "fixed z-50 min-w-[200px] overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xl)] starting:scale-95 starting:opacity-0 motion-safe:transition-[opacity,transform] motion-safe:duration-[var(--duration-fast,100ms)] motion-safe:ease-[var(--ease-standard,cubic-bezier(0.4,0,0.2,1))]";
const MENU_ROW = "flex w-full items-center rounded-md px-2 py-1.5 text-left text-[length:var(--text-label,12px)] text-[var(--ink-muted)] outline-none hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)] disabled:opacity-40";
/** The tile's own menu: a pressed-sibling of the card, never a child of its button. */
function TileMenu({ name, rows, }) {
    const trigger = useRef(null);
    const menu = useRef(null);
    const [open, setOpen] = useState(false);
    const [at, setAt] = useState(null);
    const place = useCallback(() => {
        const box = trigger.current?.getBoundingClientRect();
        if (box === undefined)
            return;
        setAt({
            left: Math.max(8, Math.min(box.right - 200, window.innerWidth - 208)),
            top: box.bottom + 4,
        });
    }, []);
    const close = useCallback((returnFocus) => {
        setOpen(false);
        setAt(null);
        if (returnFocus)
            trigger.current?.focus();
    }, []);
    useEffect(() => {
        if (!open)
            return;
        menu.current
            ?.querySelector("[role='menuitem']:not([disabled])")
            ?.focus();
        const onPointerDown = (event) => {
            const inside = trigger.current?.contains(event.target) === true ||
                menu.current?.contains(event.target) === true;
            if (!inside)
                close(false);
        };
        const onReposition = () => place();
        window.addEventListener("pointerdown", onPointerDown, true);
        window.addEventListener("resize", onReposition);
        window.addEventListener("scroll", onReposition, true);
        return () => {
            window.removeEventListener("pointerdown", onPointerDown, true);
            window.removeEventListener("resize", onReposition);
            window.removeEventListener("scroll", onReposition, true);
        };
    }, [close, open, place]);
    const label = `Actions for ${name}`;
    return (_jsxs(_Fragment, { children: [_jsx("button", { ref: trigger, type: "button", "aria-haspopup": "menu", "aria-expanded": open, "aria-label": label, title: label, onClick: () => {
                    if (!open)
                        place();
                    setOpen(!open);
                }, className: cx("tile-menu-trigger flex h-6 w-6 items-center justify-center rounded-sm text-[length:var(--text-body,13px)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]", MOTION, FOCUS_RING), children: _jsx("span", { "aria-hidden": "true", children: "\u22ef" }) }), open && at !== null
                ? createPortal(_jsx("div", { ref: menu, role: "menu", "aria-label": label, className: MENU_BOX, style: { left: at.left, top: at.top }, onKeyDown: (event) => {
                        if (event.key === "Escape") {
                            event.preventDefault();
                            close(true);
                            return;
                        }
                        menuKeyDown(event);
                    }, children: rows.map((row) => (_jsx("button", { type: "button", role: "menuitem", disabled: row.disabled === true, onClick: () => {
                            close(false);
                            row.run();
                        }, className: cx(MENU_ROW, MOTION, FOCUS_RING), children: row.label }, row.key))) }), document.body)
                : null] }));
}
export function PackHomeGrid({ packs, catalogue, query, onQuery, openPackIds, onOpen, onInstall, onUninstall, onReaskConsent, refusalLabel, onAddPack, onError, installProgress, focusSignal, "data-testid": testId = "pack-home-grid", }) {
    const search = useRef(null);
    const [selectedId, setSelectedId] = useState(null);
    const [busy, setBusy] = useState(null);
    useEffect(() => {
        if (focusSignal === undefined)
            return;
        search.current?.focus();
    }, [focusSignal]);
    const apps = packApps(packs, catalogue, openPackIds);
    const visible = apps.filter((app) => matchesPackQuery(app, query));
    const selected = selectedId === null
        ? null
        : (apps.find((app) => app.id === selectedId) ?? null);
    const perform = (id, action) => {
        if (busy !== null)
            return;
        setBusy(id);
        void Promise.resolve(action())
            .catch((error) => onError?.(error))
            .finally(() => setBusy(null));
    };
    const install = (app) => {
        perform(app.id, () => onInstall(app.id, app.version));
    };
    const update = (app) => {
        const version = app.update ?? app.version;
        perform(app.id, () => onInstall(app.id, version));
    };
    const remove = (app) => {
        perform(app.id, () => onUninstall(app.id, app.version));
    };
    const primary = (app) => {
        if (busy === app.id)
            return () => { };
        if (app.status === "installed")
            return () => onOpen(app.id);
        if (app.status === "update")
            return () => update(app);
        return () => setSelectedId(app.id);
    };
    const rows = (app) => {
        const menu = [
            { key: "details", label: "Details", run: () => setSelectedId(app.id) },
        ];
        if (app.status === "available" || app.status === "unavailable") {
            const entry = app.catalogue;
            menu.push({
                key: "install",
                label: app.installable
                    ? `Install v${app.version}`
                    : ((entry === null ? undefined : refusalLabel?.(entry)) ??
                        "Cannot install"),
                disabled: !app.installable || busy === app.id,
                run: () => install(app),
            });
        }
        if (app.installed !== null && app.installed.source === "installed") {
            menu.push({
                key: "uninstall",
                label: "Uninstall",
                disabled: busy === app.id,
                run: () => remove(app),
            });
        }
        if (app.denials.length > 0) {
            menu.push({
                key: "permissions",
                label: "Review permissions",
                run: () => setSelectedId(app.id),
            });
        }
        return menu;
    };
    return (_jsxs("div", { className: "flex min-w-0 flex-col gap-3", "data-testid": testId, children: [_jsxs("label", { className: "block min-w-0", children: [_jsx("span", { className: "sr-only", children: "Search apps" }), _jsx("input", { ref: search, type: "search", placeholder: "Search apps\u2026", autoComplete: "off", spellCheck: false, value: query, onChange: (event) => onQuery(event.target.value), onKeyDown: (event) => {
                            if (event.key !== "Escape")
                                return;
                            onQuery("");
                        }, className: cx("h-[var(--control-height,2.25rem)] w-full rounded-lg border px-[var(--control-padding-x,0.75rem)] text-[length:var(--text-body,13px)]", EDGE.strong, SURFACE.sunk, INK.base, FOCUS_RING) })] }), visible.length === 0 ? (_jsx("p", { className: cx("m-0 text-[length:var(--text-label,12px)]", INK.muted), children: query.trim().length > 0
                    ? `No app matches “${query.trim()}”.`
                    : "No apps are installed or available yet. Add one from the catalogue or a signed file." })) : (_jsx("div", { className: "grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-3", children: visible.map((app) => {
                    const mark = appMark(app, "lg");
                    const progress = installProgress?.(app.id) ?? null;
                    const failed = progress?.stage === "failed";
                    const action = failed ? (_jsx(Button, { size: "sm", variant: "primary", disabled: busy === app.id, "aria-label": `Retry ${app.name} ${app.status === "update" ? "update" : "install"}`, onClick: () => app.status === "update" ? update(app) : install(app), children: "Retry" })) : app.status === "update" ? (_jsx(Button, { size: "sm", variant: "primary", disabled: busy === app.id, "aria-label": `Update ${app.name} to v${app.update ?? app.version}`, onClick: () => update(app), children: "Update" })) : app.status === "available" ? (_jsx(Button, { size: "sm", variant: "primary", disabled: busy === app.id || !app.installable, "aria-label": app.installable
                            ? `Install v${app.version} for ${app.name}`
                            : `Cannot install ${app.name}`, onClick: () => install(app), children: app.installable ? `Install v${app.version}` : "Cannot install" })) : undefined;
                    return (_jsx(PackCard, { name: app.name, ...(app.description === null
                            ? {}
                            : { description: app.description }), ...(mark === undefined ? {} : { mark }), status: app.status, version: `v${app.version}${app.update === null ? "" : ` → v${app.update}`}`, ...(app.denials.length === 0
                            ? {}
                            : {
                                note: `${app.denials[0]?.label ?? "A permission"} is off.`,
                            }), ...(progress === null
                            ? {}
                            : { progress: _jsx(PackInstallProgress, { progress: progress }) }), ...(action === undefined ? {} : { action }), details: _jsx(Button, { size: "sm", variant: "ghost", "aria-label": `Details for ${app.name}`, onClick: () => setSelectedId(app.id), children: "Details" }), menu: _jsx(TileMenu, { name: app.name, rows: rows(app) }), onSelect: primary(app) }, app.id));
                }) })), onAddPack === undefined ? null : (_jsx("div", { children: _jsx(Button, { variant: "ghost", size: "sm", disabled: busy !== null, onClick: () => perform("add", onAddPack), children: "Add from a file\u2026" }) })), _jsx(Modal, { open: selected !== null, onClose: () => setSelectedId(null), label: selected === null ? "App details" : `${selected.name} details`, size: "lg", className: "host-chrome", children: selected === null ? null : (_jsx(PackRecord, { app: selected, busy: busy === selected.id, ...(selected.catalogue === null
                        ? {}
                        : (() => {
                            const label = refusalLabel?.(selected.catalogue);
                            return label === undefined ? {} : { refusalLabel: label };
                        })()), onOpen: onOpen, onInstall: onInstall, onUninstall: onUninstall, onReaskConsent: onReaskConsent, onClose: () => setSelectedId(null) })) })] }));
}
//# sourceMappingURL=PackHomeGrid.js.map