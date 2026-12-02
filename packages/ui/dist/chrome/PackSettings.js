import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef } from "react";
import { PackLibrary } from "./PackLibrary.js";
export const packSettingsSections = ["appearance", "home", "packs"];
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
export function PackSettings({ open, section, theme, themeChoices, screens, library, onSection, onClose, returnFocusTo, onSetTheme, onOpenScreen, onSetHomeScreen, }) {
    const mode = theme.source ?? theme.mode ?? "system";
    const density = theme.density ?? "cozy";
    const nav = useRef(new Map());
    const wasOpen = useRef(false);
    const restoreTo = useRef(null);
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
        }, children: _jsxs("div", { className: "command-box settings-box", children: [_jsxs("header", { className: "command-head settings-head", children: [_jsx("p", { className: "eyebrow", children: "Host settings" }), _jsx("h1", { id: "settings-title", children: "Settings" }), _jsx("button", { id: "settings-close", className: "command-close", type: "button", "aria-label": "Close settings", onClick: onClose, children: "\u00D7" })] }), _jsx("nav", { id: "settings-nav", className: "settings-nav", "aria-label": "Settings sections", children: packSettingsSections.map((id) => (_jsx("button", { type: "button", "data-section": id, "aria-pressed": section === id, ref: (node) => {
                            if (node === null)
                                nav.current.delete(id);
                            else
                                nav.current.set(id, node);
                        }, onClick: () => onSection(id), children: id === "appearance" ? "Appearance" : id === "home" ? "Home" : "Packs" }, id))) }), _jsxs("section", { id: "settings-appearance", className: "settings-section", "aria-label": "Appearance", hidden: section !== "appearance", children: [_jsx("h2", { children: "Palette" }), _jsx("div", { id: "settings-presets", className: "settings-choices", children: themeChoices.map((preset) => (_jsx(ChoiceButton, { label: preset.name, selected: theme.preset === preset.id, onClick: () => chooseTheme({ preset: preset.id }) }, preset.id))) }), _jsx("h2", { children: "Brightness" }), _jsx("div", { id: "settings-modes", className: "settings-choices", children: MODES.map(([value, label]) => (_jsx(ChoiceButton, { label: label, selected: mode === value, onClick: () => chooseTheme({ mode: value }) }, value))) }), _jsx("h2", { children: "Density" }), _jsx("div", { id: "settings-densities", className: "settings-choices", children: DENSITIES.map(([value, label]) => (_jsx(ChoiceButton, { label: label, selected: density === value, onClick: () => chooseTheme({ density: value }) }, value))) }), _jsx("p", { className: "settings-note", children: "The host applies this to every open app. A pack installed later opens in the same choice." })] }), _jsxs("section", { id: "settings-home", className: "settings-section", "aria-label": "Home", hidden: section !== "home", children: [_jsx("p", { className: "settings-note", children: "Home is a role, not a fixed tab. The Suite mark opens the Screen chosen here." }), _jsx("ul", { id: "settings-screens", className: "settings-screens", children: screens.length === 0 ? (_jsx("p", { className: "empty", children: "No Screens on this device." })) : (screens.map((screen) => (_jsx(SettingsHomeRow, { screen: screen, onOpenScreen: onOpenScreen, onSetHomeScreen: onSetHomeScreen }, screen.id)))) })] }), _jsx("section", { id: "settings-packs", className: "settings-section", "aria-label": "Packs", hidden: section !== "packs", children: _jsx("div", { id: "settings-apps", className: "apps-widget", children: _jsx(PackLibrary, { ...library }) }) })] }) }));
}
//# sourceMappingURL=PackSettings.js.map