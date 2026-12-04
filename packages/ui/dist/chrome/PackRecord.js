import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { INK } from "../tokens.js";
import { formatBytes } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import { packStatusSentence } from "./packView.js";
function appMark(app) {
    return hasPackMark(app.id) ? _jsx(PackMark, { id: app.id, size: "lg" }) : undefined;
}
function capabilities(app) {
    if (app.capabilities.length === 0)
        return "None. This app asks for nothing.";
    return app.capabilities
        .map((capability) => {
        const words = capability.replace(/[-_]/gu, " ");
        return words.charAt(0).toUpperCase() + words.slice(1);
    })
        .join(", ");
}
function stateLine(app) {
    if (app.status === "unavailable")
        return "This host cannot run it.";
    if (!app.installed)
        return "Not installed yet.";
    if (app.status === "update") {
        return app.open
            ? `Open now. Restart Suite to run v${app.update ?? "the update"}.`
            : "Not open.";
    }
    return app.open ? "Open now." : "Not open.";
}
export function PackRecord({ app, busy = false, onOpen, onInstall, onUninstall, onReaskConsent, refusalLabel, onClose, headingRef, "data-testid": testId = "pack-record", }) {
    const mark = appMark(app);
    const older = app.installed?.olderVersions ?? [];
    const source = app.installed?.source;
    return (_jsxs("div", { className: "pack-record", "data-testid": testId, children: [_jsxs("header", { className: "pack-record-head", children: [mark ?? (_jsx("span", { className: "pack-record-initial", "aria-hidden": "true", children: app.name.trim().slice(0, 1).toUpperCase() })), _jsxs("div", { className: "pack-record-title", children: [_jsx("h2", { ref: headingRef, tabIndex: -1, children: app.name }), _jsx("p", { children: packStatusSentence(app) })] }), onClose === undefined ? null : (_jsx("button", { type: "button", className: "command-close pack-record-close", "aria-label": "Close details", onClick: onClose, children: "\u00D7" }))] }), app.description === null ? null : (_jsx("p", { className: "pack-record-desc", children: app.description })), app.refusal === null ? null : (_jsx("p", { className: "pack-record-refusal", role: "status", children: app.refusal })), _jsxs("dl", { className: "pack-record-facts", children: [_jsx("dt", { children: "Publisher" }), _jsx("dd", { children: app.publisher?.id ?? "Unsigned development app" }), _jsx("dt", { children: "Key" }), _jsx("dd", { className: "pack-record-key", children: app.publisher?.fingerprint ??
                            "No key: this is a development directory" }), _jsx("dt", { children: "Pack id" }), _jsx("dd", { children: app.id }), _jsx("dt", { children: "Version" }), _jsx("dd", { children: app.version }), app.update === null ? null : (_jsxs(_Fragment, { children: [_jsx("dt", { children: "Available" }), _jsx("dd", { children: app.update })] })), app.sizeBytes > 0 ? (_jsxs(_Fragment, { children: [_jsx("dt", { children: "Download" }), _jsx("dd", { children: formatBytes(app.sizeBytes) })] })) : null, _jsx("dt", { children: "State" }), _jsx("dd", { children: stateLine(app) }), _jsx("dt", { children: "Capabilities" }), _jsx("dd", { children: capabilities(app) })] }), source === "development" ? (_jsx("p", { className: "pack-record-note", children: "Loaded from an unsigned development directory. It has no publisher key and cannot be updated from the catalogue." })) : null, app.denials.length === 0 ? null : (_jsx("div", { className: "pack-record-denials", children: app.denials.map((denial) => (_jsxs("div", { className: "pack-record-denial", children: [_jsxs("p", { children: [_jsxs("strong", { children: [denial.label, " is off."] }), " Suite keeps this answer until you ask again."] }), _jsx(Button, { size: "sm", variant: "ghost", "aria-label": `Ask about ${denial.label} for ${app.name}`, onClick: () => onReaskConsent(app.id, denial.capability), children: `Ask about ${denial.label}` })] }, denial.capability))) })), older.length === 0 ? null : (_jsxs("div", { className: "pack-record-older", children: [_jsx("p", { children: "Older versions stay on this device until you remove them." }), _jsx("div", { className: "pack-record-actions-row", children: older.map((version) => (_jsx(Button, { size: "sm", variant: "ghost", disabled: busy, "aria-label": `Remove v${version} from ${app.name}`, onClick: () => onUninstall(app.id, version), children: `Remove v${version}` }, version))) })] })), _jsxs("div", { className: "pack-record-actions", children: [app.status === "update" ? (_jsx(Button, { variant: "primary", disabled: busy, "aria-label": `Update to v${app.update ?? app.version} for ${app.name}`, onClick: () => onInstall(app.id, app.update ?? app.version), children: `Update to v${app.update ?? app.version}` })) : app.status === "available" ? (_jsx(Button, { variant: "primary", disabled: busy || !app.installable, "aria-label": `Install v${app.version} for ${app.name}`, onClick: () => onInstall(app.id, app.version), children: app.installable
                            ? `Install v${app.version}`
                            : (app.refusal ?? "Cannot install") })) : null, app.installed === null ? null : (_jsxs("div", { className: "pack-record-actions-row", children: [onOpen === undefined ? null : (_jsx(Button, { variant: "secondary", size: "sm", onClick: () => onOpen(app.id), children: `Open ${app.name}` })), _jsx(Button, { variant: "ghost", size: "sm", disabled: busy, "aria-label": `Reinstall ${app.version} for ${app.name}`, onClick: () => onInstall(app.id, app.version), children: `Reinstall ${app.version}` }), source === "installed" ? (_jsx(Button, { variant: "ghost", size: "sm", className: cx(INK.danger), disabled: busy, "aria-label": `Uninstall ${app.name} v${app.version}`, onClick: () => onUninstall(app.id, app.version), children: "Uninstall" })) : null] })), app.status === "unavailable" ? (_jsx(Button, { variant: "primary", disabled: true, children: refusalLabel ?? app.refusal ?? "Cannot install" })) : null, app.status === "installed" || app.status === "update" ? (_jsx("p", { className: "pack-record-note", children: "Documents and files are not removed by an update. Uninstalling the app leaves them on this device." })) : null] })] }));
}
//# sourceMappingURL=PackRecord.js.map