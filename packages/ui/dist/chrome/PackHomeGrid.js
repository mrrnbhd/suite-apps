import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { menuKeyDown } from "../menu/menuKeys.js";
import { Modal } from "../Modal.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";
import { PackCard } from "./PackCard.js";
import { formatBytes, PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
function installedApp(pack, entry) {
    return {
        id: pack.id,
        name: pack.name,
        description: pack.description ?? entry?.description ?? null,
        version: pack.version,
        status: pack.update === null ? "installed" : "update",
        installed: pack,
        catalogue: entry ?? null,
        update: pack.update?.version ?? null,
        installable: true,
        refusal: entry?.refusal ?? null,
        capabilities: pack.capabilities,
        publisher: pack.publisher,
        sizeBytes: entry?.sizeBytes ?? 0,
        denials: pack.denials,
    };
}
function catalogueApp(entry) {
    const unavailable = !entry.trusted || entry.platform.state === "unavailable";
    return {
        id: entry.id,
        name: entry.name,
        description: entry.description,
        version: entry.version,
        status: unavailable ? "unavailable" : "available",
        installed: null,
        catalogue: entry,
        update: null,
        installable: !unavailable,
        refusal: entry.refusal ??
            (entry.platform.state === "unavailable" ? entry.platform.reason : null),
        capabilities: entry.capabilities,
        publisher: entry.publisher,
        sizeBytes: entry.sizeBytes,
        denials: [],
    };
}
/**
 * Merge the two host lists into one row per app.
 *
 * The installed row wins, because it is the app a person already has. The
 * catalogue row is kept beside it when the host still lists it, so Details can
 * name a refusal or an archive size. A catalogue entry for an installed id is
 * dropped rather than drawn as a second tile.
 */
export function homeApps(packs, catalogue) {
    const entries = new Map(catalogue.map((entry) => [entry.id, entry]));
    const merged = new Map();
    for (const pack of packs)
        merged.set(pack.id, installedApp(pack, entries.get(pack.id)));
    for (const entry of catalogue) {
        if (!merged.has(entry.id))
            merged.set(entry.id, catalogueApp(entry));
    }
    return [...merged.values()];
}
function matchesQuery(app, query) {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0)
        return true;
    return `${app.name} ${app.id} ${app.description ?? ""}`.toLowerCase().includes(needle);
}
function statusSentence(app) {
    if (app.status === "update") {
        return `Installed v${app.version} · update to v${app.update ?? "a newer version"}`;
    }
    if (app.status === "installed")
        return `Installed · v${app.version}`;
    if (app.status === "unavailable")
        return "Not available on this host";
    return `Available · v${app.version}`;
}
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
        menu.current?.querySelector("[role='menuitem']:not([disabled])")?.focus();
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
                }, className: cx("flex h-6 w-6 items-center justify-center rounded-sm text-[length:var(--text-body,13px)] text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]", MOTION, FOCUS_RING), children: _jsx("span", { "aria-hidden": "true", children: "\u22ef" }) }), open && at !== null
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
export function PackHomeGrid({ packs, catalogue, query, onQuery, onOpen, onInstall, onUninstall, onReaskConsent, refusalLabel, onAddPack, onError, installProgress, focusSignal, "data-testid": testId = "pack-home-grid", }) {
    const search = useRef(null);
    const [selectedId, setSelectedId] = useState(null);
    const [busy, setBusy] = useState(null);
    useEffect(() => {
        if (focusSignal === undefined)
            return;
        search.current?.focus();
    }, [focusSignal]);
    const apps = homeApps(packs, catalogue);
    const visible = apps.filter((app) => matchesQuery(app, query));
    const selected = selectedId === null ? null : (apps.find((app) => app.id === selectedId) ?? null);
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
                    : (entry === null ? undefined : refusalLabel?.(entry)) ?? "Cannot install",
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
                    : "No apps are installed or available yet. Add one from the catalogue or a signed file." })) : (_jsx("div", { className: "grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-3", children: visible.map((app) => {
                    const mark = appMark(app, "lg");
                    const progress = installProgress?.(app.id) ?? null;
                    return (_jsx(PackCard, { name: app.name, ...(app.description === null ? {} : { description: app.description }), ...(mark === undefined ? {} : { mark }), status: app.status, version: `v${app.version}`, ...(progress === null
                            ? {}
                            : { progress: _jsx(PackInstallProgress, { progress: progress }) }), menu: _jsx(TileMenu, { name: app.name, rows: rows(app) }), onSelect: primary(app) }, app.id));
                }) })), onAddPack === undefined ? null : (_jsx("div", { children: _jsx(Button, { variant: "ghost", size: "sm", disabled: busy !== null, onClick: () => perform("add", onAddPack), children: "Add from a file\u2026" }) })), _jsx(Modal, { open: selected !== null, onClose: () => setSelectedId(null), label: selected === null ? "App details" : `${selected.name} details`, header: selected === null ? null : (_jsxs("div", { className: "flex items-start gap-3", children: [appMark(selected, "md"), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("h2", { className: "truncate text-[length:var(--text-title,15px)] text-[var(--ink)]", children: selected.name }), _jsx("p", { className: cx("mt-0.5 text-[length:var(--text-caption,11px)]", INK.muted), children: statusSentence(selected) })] })] })), footer: selected === null ? null : (_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [selected.status === "available" ? (_jsx(Button, { variant: "primary", disabled: busy !== null, onClick: () => install(selected), children: `Install v${selected.version}` })) : selected.status === "update" ? (_jsx(Button, { variant: "primary", disabled: busy !== null, onClick: () => update(selected), children: `Update to v${selected.update ?? selected.version}` })) : selected.status === "unavailable" ? (_jsx(Button, { variant: "primary", disabled: true, children: selected.catalogue === null
                                ? "Cannot install"
                                : (refusalLabel?.(selected.catalogue) ?? "Cannot install") })) : null, selected.installed !== null && selected.installed.source === "installed" ? (_jsx(Button, { variant: "danger", disabled: busy !== null, onClick: () => remove(selected), children: "Uninstall" })) : null] })), children: selected === null ? null : (_jsxs("div", { className: cx("flex flex-col gap-4 text-[length:var(--text-body,13px)]", INK.muted), children: [selected.description === null ? null : _jsx("p", { className: "m-0", children: selected.description }), selected.refusal === null ? null : (_jsx("p", { className: "m-0 rounded-md border border-[var(--hairline)] bg-[var(--surface-sunk)] p-3 text-[length:var(--text-label,12px)]", children: selected.refusal })), _jsxs("dl", { className: "grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[length:var(--text-caption,11px)]", children: [_jsx("dt", { className: INK.faint, children: "Version" }), _jsx("dd", { children: selected.version }), _jsx("dt", { className: INK.faint, children: "State" }), _jsx("dd", { children: statusSentence(selected) }), selected.publisher === null ? null : (_jsxs(_Fragment, { children: [_jsx("dt", { className: INK.faint, children: "Publisher" }), _jsx("dd", { className: "break-words", children: `${selected.publisher.id} · key ${selected.publisher.fingerprint}` })] })), _jsx("dt", { className: INK.faint, children: "Capabilities" }), _jsx("dd", { children: selected.capabilities.length === 0 ? "none" : selected.capabilities.join(", ") }), selected.sizeBytes > 0 ? (_jsxs(_Fragment, { children: [_jsx("dt", { className: INK.faint, children: "Download" }), _jsx("dd", { children: formatBytes(selected.sizeBytes) })] })) : null] }), selected.denials.length === 0 ? null : (_jsx("div", { className: "flex flex-col gap-2", children: selected.denials.map((denial) => (_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("p", { className: "m-0 flex-1 text-[length:var(--text-label,12px)]", children: `You denied ${denial.label}.` }), _jsx(Button, { size: "sm", onClick: () => onReaskConsent(selected.id, denial.capability), children: `Ask again about ${denial.label}` })] }, denial.capability))) }))] })) })] }));
}
//# sourceMappingURL=PackHomeGrid.js.map