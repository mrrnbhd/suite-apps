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
function SecretField({ id, label, value, onChange, disabled, show, onToggle, autoComplete, }) {
    return (_jsxs("div", { className: "settings-secret", children: [_jsx("label", { htmlFor: id, children: label }), _jsxs("div", { className: "settings-secret-row", children: [_jsx("input", { id: id, className: "field", type: show ? "text" : "password", autoComplete: autoComplete, spellCheck: false, value: value, disabled: disabled, onChange: (event) => onChange(event.target.value) }), _jsx("button", { type: "button", className: "action settings-reveal", "aria-pressed": show, "aria-label": `${show ? "Hide" : "Show"} ${label.toLowerCase()}`, disabled: disabled, onClick: onToggle, children: show ? "Hide" : "Show" })] })] }));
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
export function PackSettings({ open, section, theme, themeChoices, screens, library, focusPackId, toast, data, onSection, onClose, returnFocusTo, onSetTheme, onOpenScreen, onSetHomeScreen, }) {
    const mode = theme.source ?? theme.mode ?? "system";
    const density = theme.density ?? "cozy";
    const nav = useRef(new Map());
    const wasOpen = useRef(false);
    const restoreTo = useRef(null);
    const [exportPassphrase, setExportPassphrase] = useState("");
    const [exportConfirm, setExportConfirm] = useState("");
    const [restorePassphrase, setRestorePassphrase] = useState("");
    const [showExport, setShowExport] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [showRestore, setShowRestore] = useState(false);
    const [includeIdentity, setIncludeIdentity] = useState(false);
    const [replaceConfirmed, setReplaceConfirmed] = useState(false);
    const [resetOpen, setResetOpen] = useState(false);
    const [resetConfirmed, setResetConfirmed] = useState(false);
    const resetTrigger = useRef(null);
    const resetCheckbox = useRef(null);
    const returnResetFocus = useRef(false);
    const sections = data === undefined ? packSettingsSections.filter((id) => id !== "data") : packSettingsSections;
    /** Closing the surface forgets every secret it held. */
    useEffect(() => {
        if (open)
            return;
        setExportPassphrase("");
        setExportConfirm("");
        setRestorePassphrase("");
        setShowExport(false);
        setShowConfirm(false);
        setShowRestore(false);
        setIncludeIdentity(false);
        setReplaceConfirmed(false);
        setResetOpen(false);
        setResetConfirmed(false);
    }, [open]);
    // Opening the reset confirmation lands on the acknowledgement, never on the
    // destructive button. Cancel moves the keyboard back to the entry point.
    useEffect(() => {
        if (!resetOpen)
            return;
        resetCheckbox.current?.focus();
    }, [resetOpen]);
    // Cancel returns the keyboard to the entry point once it is back in the tree.
    useEffect(() => {
        if (resetOpen || !returnResetFocus.current)
            return;
        returnResetFocus.current = false;
        resetTrigger.current?.focus();
    }, [resetOpen]);
    const cancelReset = () => {
        returnResetFocus.current = true;
        setResetOpen(false);
        setResetConfirmed(false);
    };
    // A different chosen file starts a new restore, so the old passphrase and
    // confirmations cannot carry over to it.
    useEffect(() => {
        setRestorePassphrase("");
        setIncludeIdentity(false);
        setReplaceConfirmed(false);
    }, [data?.selected?.name]);
    const exportMismatch = exportConfirm.length > 0 && exportConfirm !== exportPassphrase;
    const canExport = exportPassphrase.length >= 8 && exportConfirm.length >= 8 && !exportMismatch;
    const restoreSummary = data?.selected?.summary ?? null;
    const canInspect = restorePassphrase.length > 0 && restoreSummary === null;
    const canRestore = restoreSummary !== null && restorePassphrase.length > 0 && replaceConfirmed;
    // Opening Settings puts the keyboard on the active section, as the vanilla page did.
    // A toast that names an app owns focus instead: its record is the thing to read.
    useEffect(() => {
        if (!open || (focusPackId !== null && focusPackId !== undefined))
            return;
        nav.current.get(section)?.focus();
    }, [focusPackId, open, section]);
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
        }, children: _jsxs("div", { className: "command-box settings-box", children: [_jsxs("header", { className: "command-head settings-head", children: [_jsx("h1", { id: "settings-title", children: "Settings" }), _jsx("button", { id: "settings-close", className: "command-close", type: "button", "aria-label": "Close settings", onClick: onClose, children: "\u00D7" })] }), _jsx("nav", { id: "settings-nav", className: "settings-nav", "aria-label": "Settings sections", children: sections.map((id) => (_jsx("button", { type: "button", "data-section": id, "aria-pressed": section === id, ref: (node) => {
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
                                    : "Backup" }, id))) }), _jsxs("div", { className: section === "packs" ? "settings-body is-packs" : "settings-body", children: [_jsxs("section", { id: "settings-appearance", className: "settings-section", "aria-label": "Appearance", hidden: section !== "appearance", children: [_jsx("h2", { children: "Palette" }), _jsx("div", { id: "settings-presets", className: "settings-choices", children: themeChoices.map((preset) => (_jsx(ChoiceButton, { label: preset.name, selected: theme.preset === preset.id, onClick: () => chooseTheme({ preset: preset.id }) }, preset.id))) }), _jsx("h2", { children: "Brightness" }), _jsx("div", { id: "settings-modes", className: "settings-choices", children: MODES.map(([value, label]) => (_jsx(ChoiceButton, { label: label, selected: mode === value, onClick: () => chooseTheme({ mode: value }) }, value))) }), _jsx("h2", { children: "Density" }), _jsx("div", { id: "settings-densities", className: "settings-choices", children: DENSITIES.map(([value, label]) => (_jsx(ChoiceButton, { label: label, selected: density === value, onClick: () => chooseTheme({ density: value }) }, value))) }), _jsx("p", { className: "settings-note", children: "The host applies this to every open app. A pack installed later opens in the same choice." })] }), _jsxs("section", { id: "settings-home", className: "settings-section", "aria-label": "Home", hidden: section !== "home", children: [_jsx("p", { className: "settings-note", children: "Home is a role, not a fixed tab. The Suite mark opens the Screen chosen here." }), _jsx("ul", { id: "settings-screens", className: "settings-screens", children: screens.length === 0 ? (_jsx("p", { className: "empty", children: "No Screens on this device." })) : (screens.map((screen) => (_jsx(SettingsHomeRow, { screen: screen, onOpenScreen: onOpenScreen, onSetHomeScreen: onSetHomeScreen }, screen.id)))) })] }), _jsx("section", { id: "settings-packs", className: "settings-section", "aria-label": "Packs", hidden: section !== "packs", children: _jsx("div", { id: "settings-apps", className: "apps-widget", children: _jsx(PackLibrary, { ...library, ...(focusPackId === undefined ? {} : { focusPackId }) }) }) }), data === undefined ? null : (_jsxs("section", { id: "settings-data", className: "settings-section", "aria-label": "Backup and reset", hidden: section !== "data", children: [_jsx("h2", { children: "Export a backup" }), _jsx("p", { className: "settings-note", children: "One encrypted file carries this installation's documents, app files, Screens, grants, theme and settings, and the device identity. The identity keeps app identities and sync membership; restoring it is a separate choice. Anyone with the file and its passphrase can read it." }), _jsxs("div", { className: "settings-secrets", children: [_jsx(SecretField, { id: "backup-export-passphrase", label: "Export passphrase", value: exportPassphrase, onChange: setExportPassphrase, disabled: data.busy, show: showExport, onToggle: () => setShowExport((value) => !value), autoComplete: "new-password" }), _jsx(SecretField, { id: "backup-export-confirm", label: "Confirm passphrase", value: exportConfirm, onChange: setExportConfirm, disabled: data.busy, show: showConfirm, onToggle: () => setShowConfirm((value) => !value), autoComplete: "new-password" })] }), _jsx("p", { className: "settings-note", children: "At least 8 characters. There is no recovery if it is lost." }), exportMismatch ? (_jsx("p", { className: "settings-note", role: "alert", children: "The passphrases do not match." })) : null, _jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action action-primary", disabled: data.busy || !canExport, onClick: () => {
                                            if (!canExport)
                                                return;
                                            data.onExport(exportPassphrase);
                                            setExportPassphrase("");
                                            setExportConfirm("");
                                        }, children: data.busy ? "Working…" : "Export a backup" }) }), _jsx("h2", { children: "Restore a backup" }), _jsx("p", { className: "settings-note", children: "Restoring replaces the Suite data on this device. A backup of what is here is written first, and Suite restarts when the restore finishes." }), data.selected === null ? (_jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action", disabled: data.busy, onClick: data.onChooseRestore, children: "Choose a backup\u2026" }) })) : (_jsxs(_Fragment, { children: [_jsxs("p", { className: "settings-note", children: [data.selected.name, restoreSummary === null
                                                    ? ""
                                                    : ` · ${backupDate(restoreSummary.createdAt)} · ${restoreSummary.documents} documents · ${restoreSummary.packFiles} app files · ${restoreSummary.state} settings · ${restoreSummary.identity} identity`] }), restoreSummary === null ? null : (_jsx("p", { className: "settings-note", children: restoreSummary.installedPacks.length === 0
                                                ? "No installed apps are recorded in this backup."
                                                : `Installed apps recorded: ${restoreSummary.installedPacks
                                                    .map((pack) => `${pack.id} ${pack.version}`)
                                                    .join(", ")}. Reinstall them from the catalogue.` })), _jsx("div", { className: "settings-secrets", children: _jsx(SecretField, { id: "backup-restore-passphrase", label: "Restore passphrase", value: restorePassphrase, onChange: setRestorePassphrase, disabled: data.busy, show: showRestore, onToggle: () => setShowRestore((value) => !value), autoComplete: "off" }) }), restoreSummary === null ? (_jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action", disabled: data.busy || !canInspect, onClick: () => data.onInspect(restorePassphrase), children: "Open this backup" }) })) : (_jsxs(_Fragment, { children: [restoreSummary.identity > 0 ? (_jsxs("label", { className: "settings-check", children: [_jsx("input", { type: "checkbox", checked: includeIdentity, disabled: data.busy, onChange: (event) => setIncludeIdentity(event.target.checked) }), _jsx("span", { children: "Replace this device's identity with the one in the backup. Leave it off to keep this device's current key; if this device has none, it makes a new one. Two live devices with one identity can conflict in sync." })] })) : null, _jsxs("label", { className: "settings-check", children: [_jsx("input", { type: "checkbox", checked: replaceConfirmed, disabled: data.busy, onChange: (event) => setReplaceConfirmed(event.target.checked) }), _jsx("span", { children: "I understand this replaces the Suite data on this device." })] }), _jsxs("div", { className: "settings-choices", children: [_jsx("button", { type: "button", className: "action action-confirm", disabled: data.busy || !canRestore, onClick: () => data.onRestore({
                                                                passphrase: restorePassphrase,
                                                                includeIdentity,
                                                                confirmReplace: replaceConfirmed,
                                                            }), children: data.busy ? "Restoring…" : "Restore this backup" }), _jsx("button", { type: "button", className: "action", disabled: data.busy, onClick: () => {
                                                                data.onCancelRestore();
                                                                setRestorePassphrase("");
                                                                setIncludeIdentity(false);
                                                                setReplaceConfirmed(false);
                                                            }, children: "Cancel" })] })] }))] })), data.notice === null ? null : (_jsx("p", { className: "settings-note", role: "status", children: data.notice })), _jsxs("div", { className: "settings-danger", children: [_jsx("h2", { children: "Reset Suite" }), _jsx("p", { className: "settings-note", children: "Reset returns this installation to its first-run state. It removes this device's documents, app files, consent and publisher trust, Screens, theme and settings, recents, reminders, installed apps and the device identity. The app code stays. This cannot be undone." }), _jsx("div", { className: "settings-choices", children: _jsx("button", { type: "button", className: "action", disabled: data.busy || data.resetBusy, onClick: () => {
                                                    document.getElementById("backup-export-passphrase")?.focus();
                                                }, children: "Export a backup first" }) }), resetOpen ? (_jsxs(_Fragment, { children: [_jsxs("label", { className: "settings-check", children: [_jsx("input", { ref: resetCheckbox, type: "checkbox", checked: resetConfirmed, disabled: data.resetBusy, onChange: (event) => setResetConfirmed(event.target.checked) }), _jsx("span", { children: "I understand Reset Suite removes the data listed above and cannot be undone." })] }), _jsxs("div", { className: "settings-choices", children: [_jsx("button", { type: "button", className: "action action-confirm", disabled: data.resetBusy || !resetConfirmed, onClick: () => data.onReset(), children: data.resetBusy ? "Resetting…" : "Reset Suite" }), _jsx("button", { type: "button", className: "action", disabled: data.resetBusy, onClick: cancelReset, children: "Cancel" })] })] })) : (_jsx("div", { className: "settings-choices", children: _jsx("button", { ref: resetTrigger, type: "button", className: "action", disabled: data.busy || data.resetBusy, onClick: () => setResetOpen(true), children: "Reset Suite\u2026" }) })), data.resetNotice === null ? null : (_jsx("p", { className: "settings-note", role: "alert", children: data.resetNotice }))] })] }))] }), toast ?? null] }) }));
}
//# sourceMappingURL=PackSettings.js.map