import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { DENSITIES, DENSITY_LABELS, PRESETS } from "@suite/theme";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { PackCard } from "./PackCard.js";
import { PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
const PRESET_OPTIONS = PRESETS.map((theme) => ({ id: theme.id, label: theme.name }));
const MODES = [
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
    { id: "system", label: "Follow the system" },
];
const DENSITY_OPTIONS = DENSITIES.map((density) => ({ id: density, label: DENSITY_LABELS[density] }));
function StepRail({ step }) {
    const steps = [
        { id: "apps", label: "Apps" },
        { id: "appearance", label: "Look" },
        { id: "install", label: "Install" },
    ];
    return (_jsx("ol", { "aria-label": "Setup steps", className: "m-0 flex list-none flex-wrap items-center gap-2 p-0", children: steps.map((item, index) => {
            const active = item.id === step;
            return (_jsxs("li", { className: "flex items-center gap-2", children: [_jsx("span", { "aria-hidden": "true", className: cx("flex h-6 w-6 items-center justify-center rounded-full text-[length:var(--text-caption,11px)]", active
                            ? "bg-[var(--accent)] text-[var(--on-accent)]"
                            : "bg-[var(--surface-sunk)] text-[var(--ink-muted)]"), children: index + 1 }), _jsx("span", { "aria-current": active ? "step" : undefined, className: cx("text-[length:var(--text-label,12px)]", active ? "text-[var(--ink)]" : "text-[var(--ink-muted)]"), children: item.label }), index < steps.length - 1 ? (_jsx("span", { "aria-hidden": "true", className: "text-[var(--ink-faint)]", children: "/" })) : null] }, item.id));
        }) }));
}
function Choice({ label, selected, onClick, }) {
    return (_jsx("button", { type: "button", "aria-pressed": selected, onClick: onClick, className: cx("inline-flex min-h-[var(--control-height)] items-center rounded-md border px-[var(--control-padding-x-sm)] text-[length:var(--text-label,12px)]", selected
            ? "border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--ink)]"
            : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)]"), children: label }));
}
function Appearance({ theme, onThemeChange, }) {
    return (_jsxs("div", { className: "flex flex-col gap-4", children: [_jsxs("div", { children: [_jsx("h2", { className: "text-[length:var(--text-title,15px)] font-semibold normal-case text-[var(--ink)]", children: "Palette" }), _jsx("div", { className: "mt-2 flex flex-wrap gap-[var(--control-gap)]", children: PRESET_OPTIONS.map((preset) => (_jsx(Choice, { label: preset.label, selected: theme.preset === preset.id, onClick: () => onThemeChange({ ...theme, preset: preset.id }) }, preset.id))) })] }), _jsxs("div", { children: [_jsx("h2", { className: "text-[length:var(--text-title,15px)] font-semibold normal-case text-[var(--ink)]", children: "Brightness" }), _jsx("div", { className: "mt-2 flex flex-wrap gap-[var(--control-gap)]", children: MODES.map((mode) => (_jsx(Choice, { label: mode.label, selected: theme.mode === mode.id, onClick: () => onThemeChange({ ...theme, mode: mode.id }) }, mode.id))) })] }), _jsxs("div", { children: [_jsx("h2", { className: "text-[length:var(--text-title,15px)] font-semibold normal-case text-[var(--ink)]", children: "Density" }), _jsx("p", { className: "mt-1 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]", children: "How much room controls and lists get. The type stays the same." }), _jsx("div", { className: "mt-2 flex flex-wrap gap-[var(--control-gap)]", children: DENSITY_OPTIONS.map((density) => (_jsx(Choice, { label: density.label, selected: theme.density === density.id, onClick: () => onThemeChange({ ...theme, density: density.id }) }, density.id))) })] })] }));
}
/** The access a capability means, in the words the review uses. */
const ACCESS_COPY = {
    documents: "Keeps its own documents on this device",
    files: "Reads and writes files in its own folder",
    network: "Connects to the sites it declares",
    "identity.pack": "Uses a key derived for this app",
    recents: "Reads your recent files",
    notifications: "Can show reminders",
};
function accessCopy(capability) {
    return ACCESS_COPY[capability] ?? capability.replace(/[._]/gu, " ");
}
/** The publisher's name from a host string that may also carry its key fingerprint. */
function publisherName(publisher) {
    if (publisher === undefined)
        return null;
    const [name = ""] = publisher.split(" · ");
    return name.length > 0 ? name : null;
}
function InstallReview({ packs }) {
    return (_jsxs("aside", { "aria-label": "What this installs", className: "flex flex-col gap-[var(--control-gap)]", children: [_jsx("h2", { className: "text-[length:var(--text-title,15px)] font-semibold normal-case text-[var(--ink)]", children: "What this installs" }), _jsx("div", { className: "rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-[var(--control-padding-x)]", children: packs.length === 0 ? (_jsx("p", { className: "text-[length:var(--text-label,12px)] text-[var(--ink-muted)]", children: "No apps selected. You can add them later from Home's Edit." })) : (_jsx("ul", { className: "m-0 flex list-none flex-col gap-[var(--control-gap)] p-0", children: packs.map((pack) => {
                        const publisher = publisherName(pack.publisher);
                        const fingerprint = pack.publisherFingerprint?.trim();
                        const access = [...new Set((pack.capabilities ?? []).map(accessCopy))];
                        return (_jsxs("li", { className: "rounded-lg border border-[var(--hairline)] bg-[var(--surface-sunk)] p-[var(--control-padding-x)]", children: [_jsxs("div", { className: "flex items-start gap-[var(--control-gap)]", children: [hasPackMark(pack.id) ? (_jsx(PackMark, { id: pack.id, size: "md" })) : (_jsx("span", { "aria-hidden": "true", className: "flex h-[var(--control-height-sm)] w-[var(--control-height-sm)] shrink-0 items-center justify-center rounded-md border border-[var(--hairline)] bg-[var(--surface)] text-[length:var(--text-label,12px)] text-[var(--accent)]", children: pack.name.trim().slice(0, 1).toUpperCase() })), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex items-baseline gap-2", children: [_jsx("span", { className: "min-w-0 flex-1 text-[length:var(--text-title,15px)] text-[var(--ink)]", children: pack.name }), pack.version === undefined ? null : (_jsxs("span", { className: "shrink-0 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]", children: ["v", pack.version] }))] }), pack.description === undefined ? null : (_jsx("p", { className: "mt-1 text-[length:var(--text-label,12px)] leading-relaxed text-[var(--ink-muted)]", children: pack.description }))] })] }), _jsxs("p", { className: "mt-2 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]", children: [publisher === null ? "Publisher not listed." : `Signed by ${publisher}.`, " ", "Verified against the signed catalogue."] }), fingerprint === undefined || fingerprint.length === 0 ? null : (_jsxs("p", { className: "mt-1 break-all font-mono text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]", children: ["Key fingerprint ", fingerprint] })), access.length === 0 ? null : (_jsxs("div", { className: "mt-2", children: [_jsx("p", { className: "text-[length:var(--text-label,12px)] font-semibold text-[var(--ink-muted)]", children: "Access" }), _jsx("ul", { className: "m-0 mt-1 flex list-disc flex-col gap-1 pl-4", children: access.map((line) => (_jsx("li", { className: "text-[length:var(--text-label,12px)] text-[var(--ink-muted)]", children: line }, line))) })] }))] }, pack.id));
                    }) })) })] }));
}
function InstallList({ packs, rows, installProgress, }) {
    return (_jsx("ul", { className: "m-0 flex list-none flex-col gap-2 p-0", children: rows.map((row) => {
            const pack = packs.find((candidate) => candidate.id === row.id);
            const progress = installProgress?.(row.id) ?? null;
            return (_jsxs("li", { className: "flex items-center gap-[var(--control-gap)] rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-[var(--control-padding-x)]", children: [_jsx("span", { "aria-hidden": "true", className: "flex h-[var(--control-height)] w-[var(--control-height)] shrink-0 items-center justify-center rounded-md bg-[var(--surface-sunk)] text-[length:var(--text-title,15px)] text-[var(--ink-muted)]", children: (pack?.name ?? row.id).slice(0, 1) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block text-[length:var(--text-title,15px)] text-[var(--ink)]", children: pack?.name ?? row.id }), progress === null ? (_jsx("span", { className: "mt-0.5 block text-[length:var(--text-caption,11px)] text-[var(--ink-muted)]", children: row.detail })) : (_jsx("div", { className: "mt-1", children: _jsx(PackInstallProgress, { progress: progress }) }))] }), _jsx("span", { className: cx("shrink-0 text-[length:var(--text-caption,11px)]", row.state === "failed" ? "text-[var(--danger)]" : "text-[var(--ink-muted)]"), children: row.state === "failed" ? "Failed" : row.state === "installed" ? "Done" : "" })] }, row.id));
        }) }));
}
export function FirstRun({ packs, theme, onThemeChange, onInstall, installProgress, onComplete, catalogueState = "ready", catalogueError, onRefreshCatalogue, initialStep = "apps", initialSelected, initialRows, }) {
    const [step, setStep] = useState(initialStep);
    const [selected, setSelected] = useState(() => new Set(initialSelected ?? []));
    /**
     * The host can mount the wizard before its catalogue scan answers, so the pack list may
     * arrive on a later paint. Until the person touches the selection, every available pack that
     * appears is chosen; an installed, update or unavailable row is not a choice for a new
     * profile. A card they clicked stays their answer.
     */
    const [followPacks, setFollowPacks] = useState(initialSelected === undefined);
    const [rows, setRows] = useState(initialRows ?? []);
    const [busy, setBusy] = useState(false);
    const [completeError, setCompleteError] = useState(null);
    const catalogueKnown = catalogueState === "ready";
    useEffect(() => {
        if (!followPacks)
            return;
        setSelected(new Set(packs
            .filter((pack) => (pack.status ?? "available") === "available")
            .map((pack) => pack.id)));
    }, [followPacks, packs]);
    const chosen = packs.filter((pack) => selected.has(pack.id));
    function toggle(id) {
        setFollowPacks(false);
        setSelected((current) => {
            const next = new Set(current);
            if (next.has(id))
                next.delete(id);
            else
                next.add(id);
            return next;
        });
    }
    async function install(ids) {
        setBusy(true);
        await Promise.all(ids.map(async (id) => {
            setRows((current) => current.map((row) => (row.id === id ? { ...row, state: "installing", detail: "Installing…" } : row)));
            try {
                const result = await onInstall(id);
                setRows((current) => current.map((row) => row.id === id
                    ? {
                        ...row,
                        state: result.ok ? "installed" : "failed",
                        detail: result.detail,
                    }
                    : row));
            }
            catch (error) {
                setRows((current) => current.map((row) => row.id === id
                    ? {
                        ...row,
                        state: "failed",
                        detail: error instanceof Error ? error.message : "The install was refused.",
                    }
                    : row));
            }
        }));
        setBusy(false);
    }
    async function finish() {
        if (!catalogueKnown) {
            setCompleteError(catalogueError ?? "The app catalogue has not loaded yet. Refresh and try again.");
            return;
        }
        setBusy(true);
        setCompleteError(null);
        try {
            await onComplete();
        }
        catch (error) {
            setCompleteError(error instanceof Error ? error.message : "The host could not finish setup.");
        }
        finally {
            setBusy(false);
        }
    }
    function startInstall() {
        if (!catalogueKnown) {
            setCompleteError(catalogueError ?? "The app catalogue has not loaded yet. Refresh and try again.");
            return;
        }
        if (chosen.length === 0) {
            void finish();
            return;
        }
        const ids = chosen.map((pack) => pack.id);
        setRows(ids.map((id) => ({ id, state: "queued", detail: "Waiting" })));
        setStep("install");
        void install(ids);
    }
    const failedRows = rows.filter((row) => row.state === "failed");
    const failedNames = failedRows.map((row) => packs.find((candidate) => candidate.id === row.id)?.name ?? row.id);
    const installing = rows.some((row) => row.state === "installing" || row.state === "queued");
    const finished = rows.length > 0 && rows.every((row) => row.state === "installed");
    const installTitle = failedNames.length === 0
        ? finished
            ? "You’re set."
            : "Installing your apps."
        : failedNames.length === 1
            ? `${failedNames[0]} didn’t install.`
            : `${failedNames.length} apps didn’t install.`;
    const installCopy = failedNames.length > 0
        ? "The other apps are unchanged. Retry the failed app, or continue to Home and add it later."
        : finished
            ? "Your apps are installed. Continue to Home to start."
            : "Suite verifies each signed archive before it is used. A refusal names the app and leaves the rest of the setup alone.";
    return (_jsxs("div", { className: "mx-auto flex h-[720px] max-h-full w-full max-w-[1240px] flex-col overflow-hidden rounded-xl border border-[var(--hairline)] bg-[var(--canvas)] text-[var(--ink)] shadow-[var(--shadow-xl)]", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3 sm:px-6 sm:py-4", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { "aria-hidden": "true", className: "flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)]", children: _jsx("span", { className: "h-2.5 w-2.5 rotate-45 bg-[var(--on-accent)]" }) }), _jsx("span", { className: "text-[length:var(--text-title,15px)]", children: "Suite" })] }), _jsx(StepRail, { step: step })] }), _jsxs("main", { className: "min-h-0 flex-1 overflow-auto px-4 py-6 sm:px-8 sm:py-8", children: [step === "apps" ? (_jsxs("div", { className: "mx-auto max-w-[760px]", children: [_jsx("h1", { className: "text-[length:var(--text-display,34px)]", children: "Welcome to Suite." }), _jsx("p", { className: "mt-3 max-w-[62ch] text-[length:var(--text-body,13px)] leading-relaxed text-[var(--ink-muted)]", children: "Suite is a home for small apps that keep their files on your device. Choose the ones you want now; you can add or remove them later." }), _jsx("div", { className: "mt-6", children: catalogueState === "loading" ? (_jsx("div", { className: "rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-6", children: _jsx("p", { role: "status", className: "text-[length:var(--text-body,13px)] text-[var(--ink-muted)]", children: "Reading the app catalogue\u2026" }) })) : catalogueState === "error" ? (_jsxs("div", { className: "rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-6", children: [_jsx("p", { role: "alert", className: "text-[length:var(--text-body,13px)] leading-relaxed text-[var(--ink)]", children: catalogueError ?? "The app catalogue could not be read." }), _jsx("p", { className: "mt-2 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]", children: onRefreshCatalogue === undefined
                                                ? "Setup stays open."
                                                : "Refresh to read it again. Setup stays open." }), onRefreshCatalogue === undefined ? null : (_jsx(Button, { variant: "secondary", className: "mt-4", onClick: onRefreshCatalogue, children: "Refresh" }))] })) : packs.length === 0 ? (_jsxs("div", { className: "rounded-lg border border-dashed border-[var(--border-strong)] p-6", children: [_jsx("p", { className: "text-[length:var(--text-body,13px)] text-[var(--ink)]", children: "The signed catalogue has no apps for this device right now." }), _jsx("p", { className: "mt-2 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]", children: onRefreshCatalogue === undefined
                                                ? "You can continue and add apps later from Home."
                                                : "Refresh to check again, or continue and add apps later from Home." }), onRefreshCatalogue === undefined ? null : (_jsx(Button, { variant: "secondary", className: "mt-4", onClick: onRefreshCatalogue, children: "Refresh" }))] })) : (_jsx("div", { className: "grid gap-2 sm:grid-cols-2", children: packs.map((pack) => (_jsx(PackCard, { name: pack.name, ...(hasPackMark(pack.id)
                                            ? { mark: _jsx(PackMark, { id: pack.id, size: "lg" }) }
                                            : {}), ...(pack.description === undefined ? {} : { description: pack.description }), status: pack.status ?? "available", ...(pack.version === undefined ? {} : { version: pack.version }), selected: selected.has(pack.id), onSelect: () => toggle(pack.id) }, pack.id))) })) }), _jsxs("div", { className: "mt-6 flex flex-wrap items-center gap-2", children: [_jsx(Button, { variant: "primary", onClick: () => setStep("appearance"), disabled: !catalogueKnown, children: "Continue" }), _jsx(Button, { variant: "ghost", disabled: !catalogueKnown, onClick: () => {
                                            setFollowPacks(false);
                                            setSelected(new Set());
                                            setStep("appearance");
                                        }, children: "Skip choosing for now" }), catalogueKnown ? (_jsx("span", { className: "text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]", children: chosen.length === 0 ? "No apps selected" : `${chosen.length} selected` })) : null] })] })) : null, step === "appearance" ? (_jsx("div", { className: "mx-auto max-w-[980px]", children: _jsxs("div", { className: "grid items-start gap-6 md:grid-cols-[1fr_340px] md:grid-rows-[auto_auto]", children: [_jsxs("div", { className: "flex flex-col gap-5 md:col-start-1 md:row-start-1", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-[length:var(--text-display,34px)]", children: "Make it yours." }), _jsx("p", { className: "mt-3 max-w-[62ch] text-[length:var(--text-body,13px)] leading-relaxed text-[var(--ink-muted)]", children: "Pick a palette, a brightness and how much room controls get. The apps follow the host, so this choice is the one every app opens in." })] }), _jsx(Appearance, { theme: theme, onThemeChange: onThemeChange })] }), _jsx("div", { className: "md:col-start-2 md:row-span-2 md:row-start-1", children: _jsx(InstallReview, { packs: chosen }) }), _jsxs("div", { className: "flex flex-wrap gap-2 md:col-start-1 md:row-start-2", children: [_jsx(Button, { variant: "primary", onClick: startInstall, disabled: busy || !catalogueKnown, children: chosen.length === 0
                                                ? "Continue to Home"
                                                : `Install ${chosen.length === 1 ? "1 app" : `${chosen.length} apps`}` }), _jsx(Button, { variant: "ghost", onClick: () => setStep("apps"), children: "Back" })] })] }) })) : null, step === "install" ? (_jsxs("div", { className: "mx-auto max-w-[620px]", children: [_jsx("h1", { className: "text-[length:var(--text-display,34px)]", children: installTitle }), _jsx("p", { className: "mt-3 text-[length:var(--text-body,13px)] leading-relaxed text-[var(--ink-muted)]", children: installCopy }), _jsx("div", { className: "mt-6", children: _jsx(InstallList, { packs: packs, rows: rows, ...(installProgress === undefined ? {} : { installProgress }) }) }), _jsxs("div", { className: "mt-6 flex flex-wrap gap-2", children: [_jsx(Button, { variant: "primary", onClick: () => void finish(), disabled: busy || installing || !catalogueKnown, children: "Continue to Home" }), rows.some((row) => row.state === "failed") ? (_jsx(Button, { variant: "secondary", onClick: () => void install(failedRows.map((row) => row.id)), children: "Retry failed" })) : null] })] })) : null, completeError === null ? null : (_jsx("p", { role: "alert", className: "mx-4 mt-4 text-[length:var(--text-label,12px)] text-[var(--danger)] sm:mx-8", children: completeError }))] })] }));
}
//# sourceMappingURL=FirstRun.js.map