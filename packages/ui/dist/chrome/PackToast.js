import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { cx } from "../cx.js";
import { hasPackMark, PackMark } from "./PackMark.js";
const DURATION = 6_000;
function toastSentence(notices) {
    if (notices.length === 0)
        return "";
    if (notices.length > 1) {
        const allUpdates = notices.every((notice) => notice.kind === "update");
        return `${notices.length} apps ${allUpdates ? "updated" : "installed"}.`;
    }
    const notice = notices[0];
    if (notice.kind === "update")
        return `${notice.name} updated to ${notice.version}.`;
    if (notice.kind === "reinstall") {
        return `${notice.name} ${notice.version} reinstalled.${notice.kept ? " Your documents are kept." : ""}`;
    }
    return `${notice.name} ${notice.version} installed.`;
}
function toastMark(notice) {
    if (hasPackMark(notice.id))
        return _jsx(PackMark, { id: notice.id, size: "sm" });
    return (_jsx("span", { className: "pack-toast-initial", "aria-hidden": "true", children: notice.name.trim().slice(0, 1).toUpperCase() }));
}
export function PackToast({ notices, onDetails, onDismiss, placement = "host", }) {
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const paused = hovered || focused;
    const remaining = useRef(DURATION);
    const started = useRef(0);
    const dismiss = useRef(onDismiss);
    dismiss.current = onDismiss;
    const batch = useRef("");
    useEffect(() => {
        const key = notices.map((notice) => notice.at).join(",");
        if (batch.current !== key) {
            batch.current = key;
            remaining.current = DURATION;
        }
        if (notices.length === 0 || paused)
            return;
        started.current = Date.now();
        const timer = setTimeout(() => dismiss.current(), remaining.current);
        return () => {
            clearTimeout(timer);
            remaining.current = Math.max(0, remaining.current - (Date.now() - started.current));
        };
    }, [notices, paused]);
    if (notices.length === 0)
        return null;
    const latest = notices[notices.length - 1];
    return (_jsxs("div", { className: cx("pack-toast", placement === "dialog" ? "is-dialog" : "is-host"), role: "status", "aria-live": "polite", "aria-atomic": "true", onMouseEnter: () => setHovered(true), onMouseLeave: () => setHovered(false), onFocus: () => setFocused(true), onBlur: () => setFocused(false), "data-testid": "pack-toast", children: [toastMark(latest), _jsx("p", { className: "pack-toast-text", children: toastSentence(notices) }), _jsxs("div", { className: "pack-toast-actions", children: [_jsx("button", { type: "button", className: "pack-toast-details", "aria-label": `Details for ${latest.name}`, onClick: () => onDetails(latest), children: "Details" }), _jsx("button", { type: "button", className: "pack-toast-close", "aria-label": "Dismiss", onClick: onDismiss, children: "\u00D7" })] })] }));
}
//# sourceMappingURL=PackToast.js.map