import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { DENSITIES, DENSITY_LABELS, PRESETS } from "@suite/theme";
import { Button } from "../Button.js";
import { cx } from "../cx.js";
import { PackInstallProgress } from "./PackInstallProgress.js";
import { hasPackMark, PackMark } from "./PackMark.js";
const STEPS = [
    { id: "apps", label: "Apps" },
    { id: "appearance", label: "Look" },
    { id: "install", label: "Install" },
];
const PRESET_OPTIONS = PRESETS.map((theme) => ({ id: theme.id, label: theme.name }));
const MODES = [
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
    { id: "system", label: "Follow the system" },
];
const DENSITY_OPTIONS = DENSITIES.map((density) => ({ id: density, label: DENSITY_LABELS[density] }));
const SHEET_ID = "first-run-details-sheet";
/** The phone breakpoint the layout and the Details surface share. */
function usePhoneLayout() {
    const [phone, setPhone] = useState(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function")
            return false;
        return window.matchMedia("(max-width: 767px)").matches;
    });
    useEffect(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function")
            return;
        const query = window.matchMedia("(max-width: 767px)");
        const update = () => setPhone(query.matches);
        update();
        query.addEventListener?.("change", update);
        return () => query.removeEventListener?.("change", update);
    }, []);
    return phone;
}
function CheckIcon({ className }) {
    return (_jsx("svg", { className: className, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "M13.3 4.3 6.5 11 2.7 7.2l1.4-1.4 2.4 2.4 5.4-5.3z" }) }));
}
function ChevronIcon() {
    return (_jsx("svg", { className: "first-run__chev", viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "M3.3 5.3 8 10l4.7-4.7-1.4-1.4L8 7.2 4.7 3.9z" }) }));
}
function CloseIcon() {
    return (_jsx("svg", { viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "m4.2 3.3 3.8 3.8 3.8-3.8 1 1L9 8l3.8 3.8-1 1L8 9l-3.8 3.8-1-1L7 8 3.2 4.3z" }) }));
}
function AlertIcon() {
    return (_jsx("svg", { viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "M8 1.6 15 14H1L8 1.6zm0 3.1L3.5 12.4h9L8 4.7zM7.3 6.7h1.4v3.1H7.3zm0 3.8h1.4v1.3H7.3z" }) }));
}
function DoneIcon() {
    return (_jsx("svg", { viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "M8 1.3A6.7 6.7 0 1 0 8 14.7 6.7 6.7 0 0 0 8 1.3zm3.5 5-4.2 4.2-2.5-2.5 1-1L7.3 9l3.2-3.2z" }) }));
}
function AppMark({ pack, size }) {
    if (hasPackMark(pack.id))
        return _jsx(PackMark, { id: pack.id, size: size });
    const initial = pack.name.trim().slice(0, 1).toUpperCase();
    return (_jsx("span", { className: cx("first-run__mark", `first-run__mark--${size}`), "aria-hidden": "true", children: initial.length > 0 ? initial : "?" }));
}
function StepRail({ step }) {
    const index = Math.max(0, STEPS.findIndex((item) => item.id === step));
    return (_jsxs(_Fragment, { children: [_jsx("nav", { className: "first-run__steps", "aria-label": "Setup steps", children: STEPS.map((item, position) => (_jsxs(Fragment, { children: [position === 0 ? null : (_jsx("span", { className: "first-run__step-sep", "aria-hidden": "true", children: "\u00B7" })), _jsxs("span", { className: "first-run__step", ...(item.id === step ? { "aria-current": "step" } : {}), children: [_jsx("span", { className: "first-run__pip", "aria-hidden": "true" }), item.label] })] }, item.id))) }), _jsxs("span", { className: "first-run__step-compact", children: ["Step ", index + 1, " of 3 \u00B7 ", _jsx("strong", { children: STEPS[index]?.label ?? "Apps" })] })] }));
}
function Choice({ label, selected, onClick, }) {
    return (_jsxs("button", { type: "button", "aria-pressed": selected, onClick: onClick, className: "first-run__choice", children: [_jsx(CheckIcon, { className: "first-run__tick" }), label] }));
}
function Appearance({ theme, onThemeChange, }) {
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "first-run__group", children: [_jsx("p", { className: "first-run__group-label", id: "first-run-palette", children: "Palette" }), _jsx("div", { className: "first-run__choices", role: "group", "aria-labelledby": "first-run-palette", children: PRESET_OPTIONS.map((preset) => (_jsx(Choice, { label: preset.label, selected: theme.preset === preset.id, onClick: () => onThemeChange({ ...theme, preset: preset.id }) }, preset.id))) })] }), _jsxs("div", { className: "first-run__group", children: [_jsx("p", { className: "first-run__group-label", id: "first-run-brightness", children: "Brightness" }), _jsx("div", { className: "first-run__choices", role: "group", "aria-labelledby": "first-run-brightness", children: MODES.map((mode) => (_jsx(Choice, { label: mode.label, selected: theme.mode === mode.id, onClick: () => onThemeChange({ ...theme, mode: mode.id }) }, mode.id))) })] }), _jsxs("div", { className: "first-run__group", children: [_jsx("p", { className: "first-run__group-label", id: "first-run-density", children: "Density" }), _jsx("p", { className: "first-run__group-note", children: "How much room controls and lists get. The type stays the same." }), _jsx("div", { className: "first-run__choices", role: "group", "aria-labelledby": "first-run-density", children: DENSITY_OPTIONS.map((density) => (_jsx(Choice, { label: density.label, selected: theme.density === density.id, onClick: () => onThemeChange({ ...theme, density: density.id }) }, density.id))) })] })] }));
}
function Preview({ theme, sample }) {
    const preset = PRESET_OPTIONS.find((option) => option.id === theme.preset)?.label ?? theme.preset;
    const mode = MODES.find((option) => option.id === theme.mode)?.label ?? theme.mode;
    const density = DENSITY_LABELS[theme.density];
    return (_jsxs("div", { className: "first-run__preview", children: [_jsxs("div", { className: "first-run__preview-head", children: [_jsx("span", { className: "first-run__preview-label", children: "Preview" }), _jsxs("span", { className: "first-run__preview-meta", children: [preset, " \u00B7 ", mode, " \u00B7 ", density] })] }), _jsxs("div", { className: "first-run__preview-sample", "aria-hidden": "true", children: [_jsxs("div", { className: "first-run__sample-bar", children: [_jsx(AppMark, { pack: sample, size: "sm" }), _jsx("span", { className: "first-run__sample-name", children: sample.name }), _jsx("span", { className: "first-run__sample-pill", children: "Local only" })] }), _jsx("p", { className: "first-run__sample-title", children: "A quiet place to think." }), _jsx("p", { className: "first-run__sample-copy", children: "Boards, cards and the book reader. Everything here stays on this device." }), _jsxs("div", { className: "first-run__sample-actions", children: [_jsx("span", { className: "first-run__sample-button first-run__sample-button--primary", children: "Open board" }), _jsx("span", { className: "first-run__sample-button first-run__sample-button--secondary", children: "New card" })] })] })] }));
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
function DetailsContent({ pack }) {
    const publisher = publisherName(pack.publisher);
    const fingerprint = pack.publisherFingerprint?.trim();
    const access = [...new Set((pack.capabilities ?? []).map(accessCopy))];
    return (_jsxs("div", { className: "first-run__details-body", children: [_jsxs("dl", { className: "first-run__details-list", children: [_jsx("dt", { children: "Publisher" }), _jsx("dd", { children: publisher ?? "Publisher not listed." }), fingerprint === undefined || fingerprint.length === 0 ? null : (_jsxs(_Fragment, { children: [_jsx("dt", { children: "Key fingerprint" }), _jsx("dd", { className: "first-run__mono", children: fingerprint })] })), _jsx("dt", { children: "Pack id" }), _jsx("dd", { className: "first-run__mono", children: pack.id }), access.length === 0 ? null : (_jsxs(_Fragment, { children: [_jsx("dt", { children: "Access" }), _jsx("dd", { children: _jsx("ul", { className: "first-run__access", children: access.map((line) => (_jsx("li", { children: line }, line))) }) })] }))] }), _jsx("p", { className: "first-run__details-foot", children: "Signature verified against the signed catalogue." })] }));
}
function DetailsHead({ pack, closeRef, variant, onClose, }) {
    const publisher = publisherName(pack.publisher);
    return (_jsxs("div", { className: variant === "sheet" ? "first-run__sheet-head" : "first-run__popover-head", children: [_jsx(AppMark, { pack: pack, size: "lg" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("h2", { className: variant === "sheet" ? "first-run__sheet-title" : "first-run__popover-title", ...(variant === "sheet" ? { id: "first-run-sheet-title" } : {}), children: pack.name }), _jsxs("p", { className: variant === "sheet" ? "first-run__sheet-sub" : "first-run__popover-sub", children: [pack.version === undefined ? "Version not listed" : `Version ${pack.version}`, publisher === null ? "" : ` · ${publisher}`] })] }), _jsx("button", { ref: closeRef, type: "button", className: "first-run__icon-btn", "aria-label": "Close details", onClick: onClose, children: _jsx(CloseIcon, {}) })] }));
}
function ReviewRow({ pack, open, phone, onToggle, }) {
    return (_jsxs("li", { className: "first-run__row", "data-open": open ? "true" : undefined, children: [_jsx(AppMark, { pack: pack, size: "md" }), _jsxs("div", { className: "first-run__row-main", children: [_jsxs("div", { className: "first-run__row-top", children: [_jsx("span", { className: "first-run__row-name", children: pack.name }), pack.version === undefined ? null : (_jsx("span", { className: "first-run__row-version", children: pack.version }))] }), pack.description === undefined ? null : (_jsx("p", { className: "first-run__row-desc", children: pack.description }))] }), _jsxs("button", { type: "button", className: "first-run__details", "data-first-run-details-trigger": "", "aria-label": `Details for ${pack.name}`, "aria-controls": phone ? SHEET_ID : `first-run-details-${pack.id}`, ...(phone
                    ? { "aria-haspopup": "dialog" }
                    : { "aria-expanded": open }), onClick: (event) => onToggle(pack, event.currentTarget), children: ["Details", _jsx(ChevronIcon, {})] })] }));
}
function PickerRow({ pack, selected, onSelect, }) {
    const available = (pack.status ?? "available") === "available";
    const status = pack.status === "installed"
        ? "Already installed"
        : pack.status === "update"
            ? "Update available"
            : available
                ? null
                : "Not available on this device";
    return (_jsx("li", { children: _jsxs("button", { type: "button", className: "first-run__pick", "aria-pressed": selected, ...(available ? {} : { "aria-disabled": true }), onClick: () => {
                if (available)
                    onSelect();
            }, children: [_jsx(AppMark, { pack: pack, size: "lg" }), _jsxs("span", { className: "first-run__pick-main", children: [_jsxs("span", { className: "first-run__pick-top", children: [_jsx("span", { className: "first-run__pick-name", children: pack.name }), pack.version === undefined ? null : (_jsx("span", { className: "first-run__pick-version", children: pack.version }))] }), pack.description === undefined ? null : (_jsx("span", { className: "first-run__pick-desc", children: pack.description })), status === null ? null : _jsx("span", { className: "first-run__pick-status", children: status })] }), available ? (_jsx("span", { className: "first-run__check", "aria-hidden": "true", children: _jsx(CheckIcon, {}) })) : null] }) }));
}
function InstallRow({ pack, row, progress, onRetry, }) {
    const name = pack?.name ?? row.id;
    const failed = row.state === "failed";
    const installed = row.state === "installed";
    const markPack = pack ?? { id: row.id, name };
    return (_jsxs("li", { className: "first-run__row first-run__install-row", children: [_jsx(AppMark, { pack: markPack, size: "lg" }), _jsxs("div", { className: "first-run__row-main", children: [_jsx("div", { className: "first-run__row-top", children: _jsx("span", { className: "first-run__row-name", children: name }) }), pack?.description === undefined ? null : (_jsx("p", { className: "first-run__row-desc", children: pack.description })), progress === null ? (installed ? null : (_jsx("p", { className: "first-run__row-detail", ...(failed ? { "data-tone": "danger" } : {}), children: row.detail }))) : (_jsx("div", { className: "first-run__progress", children: _jsx(PackInstallProgress, { progress: progress, label: name }) }))] }), _jsxs("div", { className: "first-run__row-tools", children: [failed ? (_jsxs("span", { className: "first-run__status", "data-tone": "danger", children: [_jsx(AlertIcon, {}), "Failed"] })) : installed ? (_jsxs("span", { className: "first-run__status", "data-tone": "success", children: [_jsx(DoneIcon, {}), "Installed"] })) : null, failed ? (_jsx(Button, { size: "sm", variant: "secondary", className: "first-run__button", "aria-label": `Retry ${name}`, onClick: () => onRetry(row.id), children: "Retry" })) : null] })] }));
}
function SummaryRow({ pack, state, tone, }) {
    return (_jsxs("li", { className: "first-run__summary-row", children: [_jsx(AppMark, { pack: pack, size: "sm" }), _jsx("span", { className: "first-run__summary-name", children: pack.name }), state === undefined ? (pack.version === undefined ? null : (_jsx("span", { className: "first-run__summary-state", children: pack.version }))) : (_jsx("span", { className: "first-run__summary-state", ...(tone === undefined ? {} : { "data-tone": tone }), children: state }))] }));
}
function Actions({ step, chosenCount, totalPacks, unavailableNames, installedCount, totalRows, failedNames, catalogueKnown, busy, installing, onSkip, onContinue, onBack, onInstall, onFinish, }) {
    let note;
    let buttons;
    if (step === "apps") {
        const extra = unavailableNames.length === 0
            ? null
            : ` · ${unavailableNames.join(", ")} ${unavailableNames.length === 1 ? "is" : "are"} unavailable on this device`;
        note = catalogueKnown ? (totalPacks === 0 ? ("No apps chosen") : (_jsxs(_Fragment, { children: [_jsxs("strong", { children: [chosenCount, " of ", totalPacks] }), " ", "chosen", extra === null ? null : _jsx("span", { className: "first-run__note-extra", children: extra })] }))) : ("Waiting for the catalogue");
        buttons = (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", className: "first-run__button", disabled: !catalogueKnown, onClick: onSkip, children: "Skip choosing for now" }), _jsx(Button, { variant: "primary", className: "first-run__button", disabled: !catalogueKnown, onClick: onContinue, children: "Continue" })] }));
    }
    else if (step === "appearance") {
        note =
            chosenCount === 0 ? ("No apps chosen") : (_jsxs(_Fragment, { children: [_jsxs("strong", { children: [chosenCount, " ", chosenCount === 1 ? "app" : "apps"] }), " ", "chosen"] }));
        buttons = (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", className: "first-run__button", onClick: onBack, children: "Back" }), _jsx(Button, { variant: "primary", className: "first-run__button", disabled: busy || !catalogueKnown, onClick: onInstall, children: chosenCount === 0
                        ? "Continue to Home"
                        : `Install ${chosenCount === 1 ? "1 app" : `${chosenCount} apps`}` })] }));
    }
    else {
        const failed = failedNames.length;
        const extra = failed === 0
            ? null
            : failed === 1
                ? ` · ${failedNames[0]} needs a retry`
                : ` · ${failed} need a retry`;
        note =
            totalRows === 0 ? ("No apps to install") : (_jsxs(_Fragment, { children: [_jsxs("strong", { children: [installedCount, " of ", totalRows] }), " ", "installed", extra === null ? null : _jsx("span", { className: "first-run__note-extra", children: extra })] }));
        buttons = (_jsx(Button, { variant: "primary", className: "first-run__button", disabled: busy || installing || !catalogueKnown, onClick: onFinish, children: "Continue to Home" }));
    }
    return (_jsxs("div", { className: "first-run__actions", children: [_jsx("p", { className: "first-run__note", children: note }), _jsx("div", { className: "first-run__buttons", children: buttons })] }));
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
    const [openDetails, setOpenDetails] = useState(null);
    const phone = usePhoneLayout();
    const triggerRef = useRef(null);
    const popoverRef = useRef(null);
    const sheetRef = useRef(null);
    const sheetCloseRef = useRef(null);
    const catalogueKnown = catalogueState === "ready";
    useEffect(() => {
        if (!followPacks)
            return;
        setSelected(new Set(packs
            .filter((pack) => (pack.status ?? "available") === "available")
            .map((pack) => pack.id)));
    }, [followPacks, packs]);
    const chosen = packs.filter((pack) => selected.has(pack.id));
    const unavailableNames = packs
        .filter((pack) => pack.status === "unavailable")
        .map((pack) => pack.name);
    const installedCount = rows.filter((row) => row.state === "installed").length;
    const failedRows = rows.filter((row) => row.state === "failed");
    const failedNames = failedRows.map((row) => packs.find((candidate) => candidate.id === row.id)?.name ?? row.id);
    const installing = rows.some((row) => row.state === "installing" || row.state === "queued");
    const finished = rows.length > 0 && rows.every((row) => row.state === "installed");
    const openDetailsPack = openDetails === null ? null : (chosen.find((pack) => pack.id === openDetails) ?? null);
    useEffect(() => {
        setOpenDetails(null);
    }, [step, phone]);
    useEffect(() => {
        setOpenDetails((current) => current === null || chosen.some((pack) => pack.id === current) ? current : null);
    }, [chosen]);
    const closeDetails = useCallback((restoreFocus) => {
        const dialog = sheetRef.current;
        if (dialog !== null) {
            if (typeof dialog.close === "function" && dialog.open)
                dialog.close();
            else
                dialog.removeAttribute("open");
        }
        setOpenDetails(null);
        if (restoreFocus)
            triggerRef.current?.focus();
    }, []);
    useEffect(() => {
        if (!phone || openDetails === null)
            return;
        const dialog = sheetRef.current;
        if (dialog === null)
            return;
        if (typeof dialog.showModal === "function") {
            if (!dialog.open)
                dialog.showModal();
        }
        else {
            dialog.setAttribute("open", "");
        }
        sheetCloseRef.current?.focus();
    }, [phone, openDetails]);
    useEffect(() => {
        if (phone || openDetails === null)
            return;
        const onKey = (event) => {
            if (event.key !== "Escape")
                return;
            event.preventDefault();
            closeDetails(true);
        };
        const onPointer = (event) => {
            const target = event.target;
            if (!(target instanceof Node))
                return;
            if (popoverRef.current?.contains(target))
                return;
            if (target instanceof Element &&
                target.closest("[data-first-run-details-trigger]") !== null) {
                return;
            }
            closeDetails(false);
        };
        document.addEventListener("keydown", onKey);
        document.addEventListener("pointerdown", onPointer);
        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("pointerdown", onPointer);
        };
    }, [phone, openDetails, closeDetails]);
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
    function toggleDetails(pack, trigger) {
        triggerRef.current = trigger;
        setOpenDetails((current) => (current === pack.id ? null : pack.id));
    }
    async function install(ids) {
        if (ids.length === 0)
            return;
        setBusy(true);
        await Promise.all(ids.map(async (id) => {
            setRows((current) => current.map((row) => row.id === id ? { ...row, state: "installing", detail: "Installing…" } : row));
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
    const installTitle = installing || rows.length === 0
        ? "Installing your apps."
        : failedNames.length > 0
            ? failedNames.length === 1
                ? `${failedNames[0]} didn’t install.`
                : `${failedNames.length} apps didn’t install.`
            : "You’re set.";
    const installCopy = failedNames.length > 0
        ? installing
            ? "One app needs a second look; the rest keep going. A refused app stays in the list with its stage."
            : "The other apps are unchanged. Retry the failed app, or continue to Home and add it later."
        : finished
            ? "Your apps are installed. Continue to Home to start."
            : "Suite checks each signature before it uses the archive. Nothing else changes while the installs run.";
    const actions = (_jsx(Actions, { step: step, chosenCount: chosen.length, totalPacks: packs.length, unavailableNames: unavailableNames, installedCount: installedCount, totalRows: rows.length, failedNames: failedNames, catalogueKnown: catalogueKnown, busy: busy, installing: installing, onSkip: () => {
            setFollowPacks(false);
            setSelected(new Set());
            setStep("appearance");
        }, onContinue: () => setStep("appearance"), onBack: () => setStep("apps"), onInstall: startInstall, onFinish: () => void finish() }));
    const marginCount = step === "install"
        ? `${installedCount} of ${rows.length}`
        : `${chosen.length} ${chosen.length === 1 ? "app" : "apps"}`;
    return (_jsxs("div", { className: "first-run", "data-step": step, children: [_jsxs("header", { className: "first-run__header", children: [_jsxs("span", { className: "first-run__brand", children: [_jsx("span", { className: "first-run__brand-tile", "aria-hidden": "true", children: _jsx("span", { className: "first-run__brand-diamond" }) }), "Suite"] }), _jsx(StepRail, { step: step })] }), _jsxs("div", { className: "first-run__shell", children: [_jsx("main", { className: "first-run__work", children: _jsxs("div", { className: "first-run__content", children: [completeError === null ? null : (_jsx("p", { className: "first-run__error", role: "alert", children: completeError })), step === "apps" ? (_jsxs(_Fragment, { children: [_jsx("h1", { className: "first-run__title", children: "Welcome to Suite." }), _jsx("p", { className: "first-run__lede", children: "Suite is a home for small apps that keep their files on your device. Choose the ones you want now; you can add or remove them later." }), catalogueState === "loading" ? (_jsx("div", { className: "first-run__notice", children: _jsx("p", { role: "status", children: "Reading the app catalogue\u2026" }) })) : catalogueState === "error" ? (_jsxs("div", { className: "first-run__notice", children: [_jsx("p", { role: "alert", children: catalogueError ?? "The app catalogue could not be read." }), _jsx("p", { children: onRefreshCatalogue === undefined
                                                        ? "Setup stays open."
                                                        : "Refresh to read it again. Setup stays open." }), onRefreshCatalogue === undefined ? null : (_jsx(Button, { variant: "secondary", className: "first-run__button", onClick: onRefreshCatalogue, children: "Refresh" }))] })) : packs.length === 0 ? (_jsxs("div", { className: "first-run__notice first-run__notice--empty", children: [_jsx("p", { children: "The signed catalogue has no apps for this device right now." }), _jsx("p", { children: onRefreshCatalogue === undefined
                                                        ? "You can continue and add apps later from Home."
                                                        : "Refresh to check again, or continue and add apps later from Home." }), onRefreshCatalogue === undefined ? null : (_jsx(Button, { variant: "secondary", className: "first-run__button", onClick: onRefreshCatalogue, children: "Refresh" }))] })) : (_jsx("ul", { className: "first-run__picker", "aria-label": "Apps", children: packs.map((pack) => (_jsx(PickerRow, { pack: pack, selected: selected.has(pack.id), onSelect: () => toggle(pack.id) }, pack.id))) }))] })) : null, step === "appearance" ? (_jsxs(_Fragment, { children: [_jsx("h1", { className: "first-run__title", children: "Make it yours." }), _jsx("p", { className: "first-run__lede", children: "Pick a palette, a brightness and how much room controls get. The apps follow the host, so this is the look every app opens in." }), _jsx(Appearance, { theme: theme, onThemeChange: onThemeChange }), _jsx(Preview, { theme: theme, sample: packs.find((pack) => pack.id === "canvas") ?? { id: "canvas", name: "Canvas" } })] })) : null, step === "install" ? (_jsxs(_Fragment, { children: [_jsx("h1", { className: "first-run__title", children: installTitle }), _jsx("p", { className: "first-run__lede", children: installCopy }), _jsx("ul", { className: "first-run__list first-run__install-list", children: rows.map((row) => (_jsx(InstallRow, { pack: packs.find((candidate) => candidate.id === row.id), row: row, progress: installProgress?.(row.id) ?? null, onRetry: (id) => void install([id]) }, row.id))) })] })) : null] }) }), _jsxs("aside", { className: "first-run__margin", "aria-labelledby": "first-run-margin-title", ...(phone && step !== "appearance" ? { "data-hidden": "true" } : {}), children: [_jsxs("div", { className: "first-run__margin-head", children: [_jsx("h2", { className: "first-run__margin-title", id: "first-run-margin-title", children: step === "install" ? "Progress" : "What this installs" }), _jsx("span", { className: "first-run__count", children: marginCount })] }), _jsxs("div", { className: "first-run__margin-body", children: [step === "apps" ? (chosen.length === 0 ? (_jsx("p", { className: "first-run__empty", children: "No apps selected. You can add them later from Home's Edit." })) : (_jsx("ul", { className: "first-run__summary", children: chosen.map((pack) => (_jsx(SummaryRow, { pack: pack }, pack.id))) }))) : null, step === "appearance" ? (chosen.length === 0 ? (_jsx("p", { className: "first-run__empty", children: "No apps selected. You can add them later from Home's Edit." })) : (_jsx("ul", { className: "first-run__list", children: chosen.map((pack) => (_jsx(ReviewRow, { pack: pack, open: openDetails === pack.id, phone: phone, onToggle: toggleDetails }, pack.id))) }))) : null, step === "install" ? (_jsx("ul", { className: "first-run__summary", children: rows.map((row) => {
                                            const pack = packs.find((candidate) => candidate.id === row.id) ?? {
                                                id: row.id,
                                                name: row.id,
                                            };
                                            const state = row.state === "failed"
                                                ? "Failed"
                                                : row.state === "installed"
                                                    ? "Installed"
                                                    : row.state === "installing"
                                                        ? "Installing"
                                                        : "Waiting";
                                            return (_jsx(SummaryRow, { pack: pack, state: state, ...(row.state === "failed"
                                                    ? { tone: "danger" }
                                                    : row.state === "installed"
                                                        ? { tone: "success" }
                                                        : {}) }, row.id));
                                        }) })) : null] }), phone ? null : _jsx("div", { className: "first-run__margin-foot", children: actions }), phone || openDetailsPack === null ? null : (_jsxs("div", { ref: popoverRef, id: `first-run-details-${openDetailsPack.id}`, className: "first-run__popover", role: "region", "aria-label": `${openDetailsPack.name} details`, children: [_jsx(DetailsHead, { pack: openDetailsPack, variant: "popover", onClose: () => closeDetails(true) }), _jsx("div", { className: "first-run__popover-body", children: _jsx(DetailsContent, { pack: openDetailsPack }) })] }))] })] }), phone ? _jsx("div", { className: "first-run__mobile-bar", children: actions }) : null, phone && openDetailsPack !== null ? (_jsxs("dialog", { ref: sheetRef, className: "first-run__sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "first-run-sheet-title", onCancel: (event) => {
                    event.preventDefault();
                    closeDetails(true);
                }, onKeyDown: (event) => {
                    if (event.key !== "Escape")
                        return;
                    event.preventDefault();
                    closeDetails(true);
                }, onClick: (event) => {
                    if (event.target === event.currentTarget)
                        closeDetails(true);
                }, children: [_jsx("div", { className: "first-run__grabber", "aria-hidden": "true" }), _jsx(DetailsHead, { pack: openDetailsPack, closeRef: sheetCloseRef, variant: "sheet", onClose: () => closeDetails(true) }), _jsx("div", { className: "first-run__sheet-body", children: _jsx(DetailsContent, { pack: openDetailsPack }) }), _jsx("div", { className: "first-run__sheet-actions", children: _jsx(Button, { variant: "secondary", className: "first-run__button", onClick: () => closeDetails(true), children: "Done" }) })] })) : null] }));
}
//# sourceMappingURL=FirstRun.js.map