import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { Modal } from "../Modal.js";
import { PackCard } from "./PackCard.js";
import { formatBytes, PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import { PackRecord } from "./PackRecord.js";
import { matchesPackQuery, packApps } from "./packView.js";
export { formatBytes };
/** The Settings breakpoint where the record shares the surface with the list. */
const NARROW = "(max-width: 767px)";
function useMedia(queryText) {
    const [matches, setMatches] = useState(() => typeof window !== "undefined" &&
        window.matchMedia?.(queryText).matches === true);
    useEffect(() => {
        if (typeof window === "undefined" || window.matchMedia === undefined)
            return;
        const query = window.matchMedia(queryText);
        const update = () => setMatches(query.matches);
        update();
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, [queryText]);
    return matches;
}
function countLabel(total) {
    return total === 0 ? "" : `${total} app${total === 1 ? "" : "s"}`;
}
function appMark(app) {
    return hasPackMark(app.id) ? _jsx(PackMark, { id: app.id, size: "lg" }) : undefined;
}
export function PackLibrary({ packs, catalogue, cataloguePresent, catalogueSource, refusalLabel, query, onQuery, openPackIds, onOpenPack, onInstallPack, onReaskConsent, onUninstallPack, onAddPack, onRotateKey, onAddRevocation, onError, installProgress, focusSignal, focusPackId, }) {
    const search = useRef(null);
    const record = useRef(null);
    const recordHeading = useRef(null);
    const focusPending = useRef(false);
    const appliedFocus = useRef(null);
    const narrow = useMedia(NARROW);
    // The two-pane index is narrow at tablet width; the installed version and the
    // available one are both in the record, so the row keeps its name instead of an ellipsis.
    const tight = useMedia("(min-width: 768px) and (max-width: 1199px)");
    const apps = useMemo(() => packApps(packs, catalogue, openPackIds), [packs, catalogue, openPackIds]);
    const visible = useMemo(() => apps.filter((app) => matchesPackQuery(app, query)), [apps, query]);
    const [selectedId, setSelectedId] = useState(null);
    const [busy, setBusy] = useState(null);
    const selected = selectedId === null
        ? null
        : (visible.find((app) => app.id === selectedId) ?? null);
    useEffect(() => {
        if (focusSignal === undefined)
            return;
        search.current?.focus();
    }, [focusSignal]);
    // A toast names one app: select it once, then get out of the way so a later press can
    // choose another row. The first row opens on a wide surface; a phone starts on the list.
    useEffect(() => {
        if (focusPackId === null || focusPackId === undefined)
            return;
        if (appliedFocus.current === focusPackId)
            return;
        if (!apps.some((app) => app.id === focusPackId))
            return;
        appliedFocus.current = focusPackId;
        focusPending.current = true;
        if (!visible.some((app) => app.id === focusPackId))
            onQuery("");
        setSelectedId(focusPackId);
    }, [apps, focusPackId, onQuery, visible]);
    useEffect(() => {
        if (focusPackId !== null &&
            focusPackId !== undefined &&
            appliedFocus.current === focusPackId) {
            return;
        }
        if (selectedId !== null && apps.some((app) => app.id === selectedId))
            return;
        setSelectedId(narrow ? null : (visible[0]?.id ?? null));
    }, [apps, focusPackId, narrow, selectedId, visible]);
    useEffect(() => {
        if (!focusPending.current || selected?.id !== focusPackId)
            return;
        focusPending.current = false;
        if (narrow)
            recordHeading.current?.focus();
        else
            record.current?.focus();
    }, [focusPackId, narrow, selected?.id]);
    const perform = (id, action) => {
        if (busy !== null)
            return;
        setBusy(id);
        void Promise.resolve(action())
            .catch((error) => onError?.(error))
            .finally(() => setBusy(null));
    };
    const install = (app) => {
        perform(app.id, () => onInstallPack(app.id, app.update ?? app.version));
    };
    const remove = (app, version) => {
        perform(app.id, () => onUninstallPack(app.id, version));
    };
    const actionFor = (app) => {
        const progress = installProgress?.(app.id) ?? null;
        const failed = progress?.stage === "failed";
        const disabled = busy === app.id || !app.installable;
        if (app.status === "update") {
            return (_jsx(Button, { variant: "secondary", size: "sm", disabled: disabled, "aria-label": failed
                    ? `Retry ${app.name} update`
                    : `Update ${app.name} to v${app.update ?? app.version}`, onClick: () => install(app), children: failed ? "Retry" : "Update" }));
        }
        if (app.status === "available") {
            return (_jsx(Button, { variant: "secondary", size: "sm", disabled: disabled, "aria-label": failed
                    ? `Retry ${app.name} install`
                    : `Install v${app.version} for ${app.name}`, onClick: () => install(app), children: failed ? "Retry" : `Install v${app.version}` }));
        }
        if (app.status === "unavailable") {
            return (_jsx(Button, { variant: "secondary", size: "sm", disabled: true, "aria-label": `Cannot install ${app.name}`, children: app.catalogue === null
                    ? "Cannot install"
                    : (refusalLabel?.(app.catalogue) ?? "Cannot install") }));
        }
        return null;
    };
    const details = (app) => (_jsx(Button, { variant: "ghost", size: "sm", "aria-label": `Details for ${app.name}`, onClick: () => setSelectedId(app.id), children: "Details" }));
    const rows = visible.map((app) => {
        const mark = appMark(app);
        const progress = installProgress?.(app.id) ?? null;
        const note = app.denials.length === 0
            ? undefined
            : `${app.denials[0]?.label ?? "A permission"} is off.`;
        return (_jsx(PackCard, { layout: "row", name: app.name, ...(app.description === null ? {} : { description: app.description }), ...(mark === undefined ? {} : { mark }), status: app.status, ...(tight
                ? {}
                : {
                    version: `v${app.version}${app.update === null ? "" : ` → v${app.update}`}`,
                }), selected: app.id === selectedId, ...(note === undefined ? {} : { note }), ...(progress === null
                ? {}
                : { progress: _jsx(PackInstallProgress, { progress: progress }) }), action: actionFor(app), details: details(app), onSelect: () => setSelectedId(app.id) }, app.id));
    });
    return (_jsxs("div", { className: cx("pack-ledger", narrow && "is-narrow"), "data-testid": "pack-library", children: [_jsxs("div", { className: "pack-ledger-index", children: [_jsxs("label", { className: "pack-ledger-search", children: [_jsx("span", { className: "visually-hidden", children: "Search apps" }), _jsx("input", { ref: search, type: "search", placeholder: "Search apps\u2026", autoComplete: "off", spellCheck: false, value: query, onChange: (event) => onQuery(event.target.value), onKeyDown: (event) => {
                                    if (event.key !== "Escape")
                                        return;
                                    onQuery("");
                                } })] }), _jsxs("div", { className: "pack-ledger-head", children: [_jsx("h2", { children: "Packs" }), _jsx("span", { className: "count", children: countLabel(apps.length) })] }), _jsx("div", { className: "pack-ledger-rows", children: visible.length === 0 ? (_jsx("div", { className: "pack-ledger-empty", children: query.trim().length > 0 ? (_jsx("p", { children: `No app matches “${query.trim()}”.` })) : (_jsxs(_Fragment, { children: [_jsx("h3", { children: "No apps yet" }), _jsx("p", { children: "Open a signed .suiteminiapp file to add one. This device has no catalogue, so there is nothing to browse." }), _jsx(Button, { variant: "primary", disabled: busy !== null, onClick: () => perform("add", onAddPack), children: "Add from a file\u2026" })] })) })) : (rows) }), _jsxs("div", { className: "pack-ledger-foot", children: [_jsxs("div", { className: "pack-ledger-foot-row", children: [apps.length === 0 ? null : (_jsx(Button, { variant: "ghost", size: "sm", disabled: busy !== null, onClick: () => perform("add", onAddPack), children: "Add from a file\u2026" })), _jsxs("details", { className: "pack-trust", children: [_jsx("summary", { children: "Publisher trust\u2026" }), _jsxs("div", { className: "pack-trust-rows", children: [_jsx(Button, { variant: "ghost", size: "sm", disabled: busy !== null, onClick: () => perform("rotate", onRotateKey), children: "Rotate a key\u2026" }), _jsx(Button, { variant: "ghost", size: "sm", disabled: busy !== null, onClick: () => perform("revoke", onAddRevocation), children: "Add a revocation\u2026" })] })] })] }), _jsx("p", { className: "pack-ledger-source", children: cataloguePresent
                                    ? catalogueSource
                                    : "No catalogue is configured on this device." })] })] }), selected === null ? (_jsx("aside", { className: "pack-ledger-record", "aria-label": "App record", children: _jsx("div", { className: "pack-ledger-record-empty", children: _jsx("p", { children: apps.length === 0
                            ? "Nothing to show yet. Install an app to see its publisher, key and permissions."
                            : "Select an app to see its publisher, key and permissions here." }) }) })) : (_jsx("aside", { className: "pack-ledger-record", "aria-label": "App record", ref: record, tabIndex: -1, children: _jsx(PackRecord, { app: selected, busy: busy === selected.id, ...(selected.catalogue === null
                        ? {}
                        : (() => {
                            const label = refusalLabel?.(selected.catalogue);
                            return label === undefined ? {} : { refusalLabel: label };
                        })()), onOpen: onOpenPack, onInstall: (id, version) => perform(id, () => onInstallPack(id, version)), onUninstall: (_id, version) => remove(selected, version), onReaskConsent: onReaskConsent }) })), selected === null ? null : (_jsx(Modal, { open: narrow, onClose: () => setSelectedId(null), label: `${selected.name} details`, size: "lg", initialFocus: recordHeading, className: "host-chrome pack-ledger-sheet max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[88vh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none", children: _jsx(PackRecord, { app: selected, busy: busy === selected.id, headingRef: recordHeading, ...(selected.catalogue === null
                        ? {}
                        : (() => {
                            const label = refusalLabel?.(selected.catalogue);
                            return label === undefined ? {} : { refusalLabel: label };
                        })()), onOpen: onOpenPack, onInstall: (id, version) => perform(id, () => onInstallPack(id, version)), onUninstall: (_id, version) => remove(selected, version), onReaskConsent: onReaskConsent, onClose: () => setSelectedId(null) }) }))] }));
}
//# sourceMappingURL=PackLibrary.js.map