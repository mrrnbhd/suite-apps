import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
function countLabel(total, noun) {
    return total === 0 ? "" : `${total} ${noun}${total === 1 ? "" : "s"}`;
}
/** The sentence a refused catalogue entry's disabled action carries. */
export function refusalActionLabel(entry) {
    const refusal = entry.refusal ?? "";
    // The refusal sentence wins over platform state: an entry can be both untrusted and
    // incompatible, and "publisher not trusted" is the reason that blocks it first.
    if (/not available on this host/i.test(refusal)) {
        return "Not available on this host";
    }
    if (/needs (?:host|pack contract)/i.test(refusal) || /newer Suite Desk/i.test(refusal)) {
        return "Needs a newer Suite Desk";
    }
    if (/publisher/i.test(refusal) ||
        /trust store/i.test(refusal) ||
        /not signed by/i.test(refusal)) {
        return "Publisher not trusted";
    }
    return "Cannot install";
}
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0)
        return "";
    if (bytes < 1024)
        return `${bytes} B`;
    if (bytes < 1024 * 1024)
        return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function matchesQuery(name, id, description, query) {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0)
        return true;
    return `${name} ${id} ${description ?? ""}`.toLowerCase().includes(needle);
}
function useBusy(onError) {
    const [busy, setBusy] = useState(false);
    const perform = (action) => {
        setBusy(true);
        void Promise.resolve(action())
            .catch((error) => onError?.(error))
            .finally(() => setBusy(false));
    };
    return [busy, perform];
}
function CardDisclosure({ publisher }) {
    if (!publisher)
        return null;
    return (_jsxs("details", { className: "card-details", children: [_jsx("summary", { children: "More details" }), _jsxs("p", { className: "card-publisher", children: ["Publisher ", publisher.id, " \u00B7 key ", publisher.fingerprint] })] }));
}
/** A small action button that never lets a press reach the card behind it. */
function ActionButton({ label, onClick, className, disabled, ariaLabel, }) {
    return (_jsx("button", { type: "button", className: className === undefined ? "action" : `action ${className}`, disabled: disabled, "aria-label": ariaLabel, onClick: (event) => {
            event.stopPropagation();
            onClick();
        }, children: label }));
}
function InstalledTile({ pack, onOpenPack, onInstallPack, onReaskConsent, onUninstallPack, onError, }) {
    const [busy, perform] = useBusy(onError);
    const update = pack.update;
    const older = pack.olderVersions;
    const denials = pack.denials;
    const hasActions = update !== null || denials.length > 0 || older.length > 0 || pack.source === "installed";
    return (_jsxs("div", { className: "tile", children: [_jsxs("button", { type: "button", className: "card", title: `Open ${pack.name}`, onClick: () => onOpenPack(pack.id), children: [_jsxs("div", { className: "card-top", children: [_jsx("span", { className: "card-dot", "aria-hidden": "true", style: { background: pack.color } }), _jsx("span", { className: "card-name", children: pack.name }), pack.source === "development" ? (_jsx("span", { className: "pill pill-dev", title: "Loaded from an unsigned development directory", children: "dev" })) : update !== null ? (_jsx("span", { className: "pill pill-update", children: "update" })) : (_jsx("span", { className: "pill pill-installed", children: "installed" })), _jsx("span", { className: "card-version", children: `v${pack.version}` })] }), _jsx("p", { className: "card-description", children: pack.description ?? "A sandboxed Suite pack." }), _jsxs("div", { className: "card-meta", children: [pack.capabilities.map((capability) => (_jsx("span", { className: "pill", children: capability }, capability))), pack.capabilities.length === 0 ? _jsx("span", { className: "pill", children: "no capabilities" }) : null] }), denials.map((denial) => (_jsxs("p", { className: "card-warning", children: ["You denied ", denial.label, ". The host keeps that answer until you ask again."] }, denial.capability)))] }), _jsx(CardDisclosure, { publisher: pack.publisher }), hasActions ? (_jsxs("div", { className: "tile-actions", children: [update !== null ? (_jsx(ActionButton, { label: `Update to v${update.version}`, className: "action-primary", disabled: busy, onClick: () => perform(() => onInstallPack(update.id, update.version)) })) : null, denials.map((denial) => (_jsx(ActionButton, { label: `Ask again about ${denial.label}`, onClick: () => onReaskConsent(pack.id, denial.capability) }, denial.capability))), older.map((version) => (_jsx(ActionButton, { label: `Remove v${version}`, onClick: () => onUninstallPack(pack.id, version) }, version))), pack.source === "installed" ? (_jsx(ActionButton, { label: "Uninstall", className: "action-danger", onClick: () => onUninstallPack(pack.id, pack.version) })) : null] })) : null] }));
}
function CatalogueTile({ entry, onInstallPack, onError, }) {
    const [busy, perform] = useBusy(onError);
    const name = entry.name.length > 0 ? entry.name : entry.id;
    const labelled = !entry.trusted
        ? { className: "pill pill-refused", text: "refused" }
        : entry.platform.state === "unavailable"
            ? { className: "pill pill-refused", text: "unavailable" }
            : { className: "pill pill-available", text: "available" };
    const size = formatBytes(entry.sizeBytes);
    return (_jsxs("div", { className: "tile", children: [_jsxs("div", { className: "card card-static", children: [_jsxs("div", { className: "card-top", children: [_jsx("span", { className: "card-dot", "aria-hidden": "true", style: { background: entry.color } }), _jsx("span", { className: "card-name", children: name }), _jsx("span", { className: labelled.className, children: labelled.text }), entry.version.length > 0 ? (_jsx("span", { className: "card-version", children: `v${entry.version}` })) : null, size.length > 0 ? _jsx("span", { className: "card-version", children: size }) : null] }), _jsx("p", { className: "card-description", children: entry.description ??
                            (entry.trusted
                                ? "A signed pack in the catalogue."
                                : "This archive cannot be installed.") }), entry.capabilities.length > 0 ? (_jsx("div", { className: "card-meta", children: entry.capabilities.map((capability) => (_jsx("span", { className: "pill", children: capability }, capability))) })) : null, !entry.trusted ? (_jsx("p", { className: "card-warning", children: entry.refusal ?? "This archive could not be verified." })) : entry.platform.state === "unavailable" ? (_jsx("p", { className: "card-warning", children: entry.platform.reason ?? "This pack is not available on this host." })) : entry.platform.state === "unknown" && entry.platform.reason ? (_jsx("p", { className: "card-warning", children: entry.platform.reason })) : null] }), _jsx(CardDisclosure, { publisher: entry.publisher }), _jsx("div", { className: "tile-actions", children: !entry.trusted ? (_jsx(ActionButton, { label: refusalActionLabel(entry), disabled: true, onClick: () => { } })) : entry.platform.state === "unavailable" ? (_jsx(ActionButton, { label: "Not available on this host", disabled: true, onClick: () => { } })) : (_jsx(ActionButton, { label: `Install v${entry.version}`, className: "action-primary", disabled: busy, onClick: () => perform(() => onInstallPack(entry.id, entry.version)) })) })] }));
}
/** One trust action: a signed file the person chooses, disabled while it runs. */
function TrustAction({ label, run, onError, }) {
    const [busy, perform] = useBusy(onError);
    return (_jsx("button", { type: "button", className: "install", disabled: busy, onClick: () => perform(run), children: label }));
}
export function PackLibrary({ packs, catalogue, catalogueSource, query, onQuery, onOpenPack, onInstallPack, onReaskConsent, onUninstallPack, onAddPack, onRotateKey, onAddRevocation, onError, focusSignal, }) {
    const search = useRef(null);
    // The Screen hands the search focus back on openHome; Settings has no signal and
    // keeps the person's own focus.
    useEffect(() => {
        if (focusSignal === undefined)
            return;
        search.current?.focus();
    }, [focusSignal]);
    const installedMatches = packs.filter((pack) => matchesQuery(pack.name, pack.id, pack.description, query));
    const catalogueMatches = catalogue.filter((entry) => matchesQuery(entry.name, entry.id, entry.description, query));
    const allIds = new Set([...packs.map((pack) => pack.id), ...catalogue.map((entry) => entry.id)]);
    const total = allIds.size;
    const isQuery = query.trim().length > 0;
    const noMatches = isQuery && installedMatches.length === 0 && catalogueMatches.length === 0;
    return (_jsxs(_Fragment, { children: [_jsxs("label", { className: "search", children: [_jsx("span", { className: "visually-hidden", children: "Search packs" }), _jsx("input", { ref: search, type: "search", placeholder: "Search packs\u2026", autoComplete: "off", spellCheck: false, value: query, onChange: (event) => onQuery(event.target.value), onKeyDown: (event) => {
                            if (event.key !== "Escape")
                                return;
                            onQuery("");
                        } })] }), _jsxs("section", { children: [_jsxs("div", { className: "section-head", children: [_jsx("h2", { children: "Packs" }), _jsx("span", { className: "count", children: countLabel(total, "pack") })] }), _jsx("p", { className: "muted", children: "Packs arrive from the signed catalogue or as a .suitepack file. Installing adds one to this device, updating keeps the old version until you remove it, and reinstalling replaces the install while keeping its documents. A new app opens right away; restart Suite to run a new version of an app that is already open." }), _jsx("p", { className: "muted catalogue-source", children: catalogueSource }), _jsx("div", { className: "grid", children: noMatches ? (_jsx("p", { className: "empty", children: `No pack matches “${query.trim()}”.` })) : !isQuery && total === 0 ? (_jsx("p", { className: "empty", children: "No packs are available from the catalogue. Use Add pack\u2026 to install a signed .suitepack file." })) : (_jsxs(_Fragment, { children: [!isQuery && packs.length === 0 ? (_jsx("p", { className: "empty", children: "No packs are installed. Add a signed pack or install one from the catalogue below." })) : null, installedMatches.map((pack) => (_jsx(InstalledTile, { pack: pack, onOpenPack: onOpenPack, onInstallPack: onInstallPack, onReaskConsent: onReaskConsent, onUninstallPack: onUninstallPack, onError: onError }, `installed:${pack.id}`))), !isQuery && catalogue.length === 0 ? (_jsx("p", { className: "empty", children: "No packs are available from the catalogue. Use Add pack\u2026 to install a signed .suitepack file." })) : null, catalogueMatches.map((entry) => (_jsx(CatalogueTile, { entry: entry, onInstallPack: onInstallPack, onError: onError }, `catalogue:${entry.id}`)))] })) }), _jsxs("div", { className: "trust-actions", children: [_jsx(TrustAction, { label: "Add pack\u2026", run: onAddPack, onError: onError }), _jsx(TrustAction, { label: "Rotate a key\u2026", run: onRotateKey, onError: onError }), _jsx(TrustAction, { label: "Add revocation\u2026", run: onAddRevocation, onError: onError })] })] })] }));
}
//# sourceMappingURL=PackLibrary.js.map