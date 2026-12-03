import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { PackLibrary } from "./PackLibrary.js";
export const packSettingsSections = ["appearance", "home", "packs", "data"];
const MODES = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["system", "Follow the system"],
];
const DENSITIES = [
    ["compact", "Compact"],
    ["cozy", "Cozy"],
    ["comfortable", "Comfortable"],
];
function ChoiceButton({ label, selected, onClick, }) {
    return (_jsx("button", { type: "button", className: selected ? "action settings-choice is-selected" : "action settings-choice", "aria-pressed": selected, onClick: (event) => {
            event.stopPropagation();
            onClick();
        }, children: label }));
}
function ActionButton({ label, onClick, disabled, ariaLabel, }) {
    return (_jsx("button", { type: "button", className: "action", disabled: disabled, "aria-label": ariaLabel, onClick: (event) => {
            event.stopPropagation();
            onClick();
        }, children: label }));
}
function backupDate(createdAt) {
    const date = new Date(createdAt);
    return Number.isNaN(date.getTime()) ? "an unknown date" : date.toLocaleString();
}
function SettingsHomeRow({ screen, onOpenScreen, onSetHomeScreen, }) {
    return (_jsxs("li", { className: "settings-screen", children: [_jsxs("div", { className: "settings-screen-name", children: [_jsx("span", { children: screen.name }), screen.home ? _jsx("span", { className: "screen-badge", children: "Home" }) : null, screen.open ? _jsx("span", { className: "screen-badge", children: "Open" }) : null, screen.readable === false ? _jsx("span", { className: "screen-badge", children: "Unavailable" }) : null] }), _jsxs("div", { className: "settings-screen-tools", children: [_jsx(ActionButton, { label: "Open", ariaLabel: `Open ${screen.name}`, onClick: () => onOpenScreen(screen.id) }), _jsx(ActionButton, { label: screen.home ? "This is Home" : "Set as Home", ariaLabel: `${screen.home ? "This is Home" : "Set as Home"}: ${screen.name}`, disabled: screen.home || screen.readable === false, onClick: () => onSetHomeScreen(screen.id) })] })] }));
}
/**
 * The host Settings surface.
 *
 * Appearance is host state, Home is a role over the Screen set, and Packs is the same
 * catalogue widget a Screen can hold. It draws the snapshot it is given and calls a callback;
 * it never keeps a preference or a document here.
 */
export function PackSettings({ open, section, theme, themeChoices, screens, library, data, onSection, onClose, returnFocusTo, onSetTheme, onOpenScreen, onSetHomeScreen, }) {
    const mode = theme.source ?? theme.mode ?? "system";
    const density = theme.density ?? "cozy";
    const nav = useRef(new Map());
    const wasOpen = useRef(false);
    const restoreTo = useRef(null);
    const [exportPassphrase, setExportPassphrase] = useState("");
    const [exportConfirm, setExportConfirm] = useState("");
    const [restorePassphrase, setRestorePassphrase] = useState("");
    const [includeIdentity, setIncludeIdentity] = useState(false);
    const [replaceConfirmed, setReplaceConfirmed] = useState(false);
    const [exportMismatch, setExportMismatch] = useState(false);
    const sections = data === undefined ? packSettingsSections.filter((id) => id !== "data") : packSettingsSections;
    /** Closing the surface forgets every secret it held. */
    useEffect(() => {
        if (open)
            return;
        setExportPassphrase("");
        setExportConfirm("");
        setRestorePassphrase("");
        setIncludeIdentity(false);
        setReplaceConfirmed(false);
        setExportMismatch(false);
    }, [open]);
    // A different chosen file starts a new restore, so the old passphrase and
    // confirmations cannot carry over to it.
    useEffect(() => {
        setRestorePassphrase("");
        setIncludeIdentity(false);
        setReplaceConfirmed(false);
    }, [data?.selected?.name]);
    const canExport = exportPassphrase.length >= 8 && exportPassphrase === exportConfirm;
    const restoreSummary = data?.selected?.summary ?? null;
    const canInspect = restorePassphrase.length > 0 && restoreSummary === null;
    const canRestore = restoreSummary !== null && restorePassphrase.length > 0 && replaceConfirmed;
    // Opening Settings puts the keyboard on the active section, as the vanilla page did.
    useEffect(() => {
        if (!open)
            return;
        nav.current.get(section)?.focus();
    }, [open, section]);
    /**
     * Closing puts the keyboard back on the control that opened Settings.
     *
     * A section keeps no state once closed, so the host hands in the trigger element. The
     * element is checked for connection: a bar that was replaced while Settings was up leaves
     * nothing to focus, and focusing a detached node would silently drop the keyboard.
     */
    useEffect(() => {
        if (open) {
            wasOpen.current = true;
            restoreTo.current = returnFocusTo ?? null;
            return;
        }
        if (!wasOpen.current)
            return;
        wasOpen.current = false;
        const target = restoreTo.current;
        restoreTo.current = null;
        if (target?.isConnected === true)
            target.focus();
    }, [open, returnFocusTo]);
    /** Apply one choice: merge it with the resolved theme the host already draws. */
    const chooseTheme = (patch) => {
        onSetTheme({
            preset: theme.preset ?? "suite",
            mode: theme.source ?? "system",
            density: theme.density ?? "cozy",
            ...patch,
        });
    };
    return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a press on the backdrop closes; Escape is bound on the document by the shell.
    _jsx("section", { id: "settings-surface", className: "command-surface settings-surface", role: "dialog", "aria-modal": "true", "aria-labelledby": "settings-title", hidden: !open, onClick: (event) => {
            if (event.target === event.currentTarget)
                onClose();
        }, children: _jsxs("div", { className: "command-box settings-box", children: [_jsxs("header", { className: "command-head settings-head", children: [_jsx("p", { className: "eyebrow", children: "Host settings" }), _jsx("h1", { id: "settings-title", children: "Settings" }), _jsx("button", { id: "settings-close", className: "command-close", type: "button", "aria-label": "Close settings", onClick: onClose, children: "\u00D7" })] }), _jsx("nav", { id: "settings-nav", className: "settings-nav", "aria-label": "Settings sections", children: sections.map((id) => (_jsx("button", { type: "button", "data-section": id, "aria-pressed": section === id, ref: (node) => {
                            if (node === null)
                                nav.current.delete(id);
                            else
                                nav.current.set(id, node);
                        }, onClick: () => onSection(id), children: id === "appearance"
                            ? "Appearance"
                            : id === "home"
                                ? "Home"
                                : id === "packs"
                                    ? "Packs"
                                    : "Backup" }, id))) }), _jsxs("section", { id: "settings-appearance", className: "settings-section", "aria-label": "Appearance", hidden: section !== "appearance", children: [_jsx("h2", { children: "Palette" }), _jsx("div", { id: "settings-presets", className: "settings-choices", children: themeChoices.map((preset) => (_jsx(ChoiceButton, { label: preset.name, selected: theme.preset === preset.id, onClick: () => chooseTheme({ preset: preset.id }) }, preset.id))) }), _jsx("h2", { children: "Brightness" }), _jsx("div", { id: "settings-modes", className: "settings-choices", children: MODES.map(([value, label]) => (_jsx(ChoiceButton, { label: label, selected: mode === value, onClick: () => chooseTheme({ mode: value }) }, value))) }), _jsx("h2", { children: "Density" }), _jsx("div", { id: "settings-densities", className: "settings-choices", children: DENSITIES.map(([value, label]) => (_jsx(ChoiceButton, { label: label, selected: density === value, onClick: () => chooseTheme({ density: value }) }, value))) }), _jsx("p", { className: "settings-note", children: "The host applies this to every open app. A pack installed later opens in the same choice." })] }), _jsxs("section", { id: "settings-home", className: "settings-section", "aria-label": "Home", hidden: section !== "home", children: [_jsx("p", { className: "settings-note", children: "Home is a role, not a fixed tab. The Suite mark opens the Screen chosen here." }), _jsx("ul", { id: "settings-screens", className: "settings-screens", children: screens.length === 0 ? (_jsx("p", { className: "empty", children: "No Screens on this device." })) : (screens.map((screen) => (_jsx(SettingsHomeRow, { screen: screen, onOpenScreen: onOpenScreen, onSetHomeScreen: onSetHomeScreen }, screen.id)))) })] }), _jsx("section", { id: "settings-packs", className: "settings-section", "aria-label": "Packs", hidden: section !== "packs", children: _jsx("div", { id: "settings-apps", className: "apps-widget", children: _jsx(PackLibrary, { ...library }) }) }), data === undefined ? null : (_jsxs("section", { id: "settings-data", className: "settings-section", "aria-label": "Backup", hidden: section !== "data", children: [_jsx("h2", { children: "Export a backup" }), _jsx("p", { className: "settings-note", children: "One encrypted file carries this installation's documents, app files, Screens, grants, theme and settings. The device identity is included so app identities and sync membership survive. Anyone with the file and its passphrase can read it." }), _jsxs("label", { className: "field", children: [_jsx("span", { className: "field-label", children: "Passphrase" }), _jsx("input", { className: "field", type: "password", "aria-label": "Export passphrase", autoComplete: "new-password", spellCheck: false, value: exportPassphrase, disabled: data.busy, onChange: (event) => {
                                        setExportPassphrase(event.target.value);
                                        setExportMismatch(false);
                                    } })] }), _jsxs("label", { className: "field", children: [_jsx("span", { className: "field-label", children: "Confirm passphrase" }), _jsx("input", { className: "field", type: "password", "aria-label": "Export passphrase confirmation", autoComplete: "new-password", spellCheck: false, value: exportConfirm, disabled: data.busy, onChange: (event) => {
                                        setExportConfirm(event.target.value);
                                        setExportMismatch(false);
                                    } })] }), _jsx("p", { className: "settings-note", children: "At least 8 characters. There is no recovery if it is lost." }), exportMismatch ? (_jsx("p", { className: "settings-note", role: "status", children: "The passphrases do not match." })) : null, _jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action action-primary", disabled: data.busy || !canExport, onClick: () => {
                                    if (exportPassphrase !== exportConfirm) {
                                        setExportMismatch(true);
                                        return;
                                    }
                                    data.onExport(exportPassphrase);
                                    setExportPassphrase("");
                                    setExportConfirm("");
                                }, children: data.busy ? "Working…" : "Export a backup" }) }), _jsx("h2", { children: "Restore a backup" }), _jsx("p", { className: "settings-note", children: "Restoring replaces the Suite data on this device. A backup of what is here is written first, and Suite restarts when the restore finishes." }), data.selected === null ? (_jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action", disabled: data.busy, onClick: data.onChooseRestore, children: "Choose a backup\u2026" }) })) : (_jsxs(_Fragment, { children: [_jsxs("p", { className: "settings-note", children: [data.selected.name, restoreSummary === null
                                            ? ""
                                            : ` · ${backupDate(restoreSummary.createdAt)} · ${restoreSummary.documents} documents · ${restoreSummary.packFiles} app files · ${restoreSummary.state} settings · ${restoreSummary.identity} identity`] }), restoreSummary === null ? null : (_jsx("p", { className: "settings-note", children: restoreSummary.installedPacks.length === 0
                                        ? "No installed apps are recorded; the catalogue can reinstall them."
                                        : `Installed apps: ${restoreSummary.installedPacks
                                            .map((pack) => `${pack.id} ${pack.version}`)
                                            .join(", ")}.` })), _jsxs("label", { className: "field", children: [_jsx("span", { className: "field-label", children: "Passphrase" }), _jsx("input", { className: "field", type: "password", "aria-label": "Restore passphrase", autoComplete: "off", spellCheck: false, value: restorePassphrase, disabled: data.busy, onChange: (event) => setRestorePassphrase(event.target.value) })] }), restoreSummary === null ? (_jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action", disabled: data.busy || !canInspect, onClick: () => data.onInspect(restorePassphrase), children: "Open this backup" }) })) : (_jsxs(_Fragment, { children: [restoreSummary.identity > 0 ? (_jsxs("label", { className: "field", children: [_jsx("input", { type: "checkbox", checked: includeIdentity, disabled: data.busy, onChange: (event) => setIncludeIdentity(event.target.checked) }), _jsx("span", { className: "field-label", children: "Include this device's identity. Restoring it replaces the key this device uses, and two live devices with one identity can conflict in sync." })] })) : null, _jsxs("label", { className: "field", children: [_jsx("input", { type: "checkbox", checked: replaceConfirmed, disabled: data.busy, onChange: (event) => setReplaceConfirmed(event.target.checked) }), _jsx("span", { className: "field-label", children: "I understand this replaces the Suite data on this device." })] }), _jsxs("div", { className: "settings-choices", children: [_jsx("button", { type: "button", className: "action action-confirm", disabled: data.busy || !canRestore, onClick: () => data.onRestore({
                                                        passphrase: restorePassphrase,
                                                        includeIdentity,
                                                        confirmReplace: replaceConfirmed,
                                                    }), children: data.busy ? "Restoring…" : "Restore this backup" }), _jsx("button", { type: "button", className: "action", disabled: data.busy, onClick: () => {
                                                        data.onCancelRestore();
                                                        setRestorePassphrase("");
                                                        setIncludeIdentity(false);
                                                        setReplaceConfirmed(false);
                                                    }, children: "Cancel" })] })] }))] })), data.notice === null ? null : (_jsx("p", { className: "settings-note", role: "status", children: data.notice }))] }))] }) }));
}
//# sourceMappingURL=PackSettings.js.map