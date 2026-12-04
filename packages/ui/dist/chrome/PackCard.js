import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "../cx.js";
import { EDGE, FOCUS_RING, INK, MOTION, SURFACE } from "../tokens.js";
const STATUS_LABEL = {
    installed: "Installed",
    update: "Update available",
    available: "Available",
    unavailable: "Unavailable",
};
/**
 * One app in a host's catalogue or Home grid.
 *
 * The card draws only what a person scanning a shelf needs: the app's own mark, its name, one
 * sentence and its state. Which action the press takes — open, preview, install or update —
 * belongs to the caller, so the same card is a catalogue chooser and a launcher without a
 * second tile. The technical record stays in the details the caller opens from `menu`.
 */
export function PackCard({ name, description, icon, mark, status = "available", version, progress, selected = false, menu, note, action, details, layout = "card", onSelect, }) {
    const row = layout === "row";
    return (_jsxs("div", { className: cx("group relative flex h-full w-full min-w-0 rounded-lg border", row ? "flex-row items-stretch" : "flex-col", selected
            ? "border-[var(--accent)] bg-[var(--surface-strong)]"
            : cx(EDGE.hairline, SURFACE.base), MOTION), children: [_jsxs("button", { type: "button", "aria-pressed": selected, onClick: onSelect, className: cx("flex w-full flex-1 items-start gap-3 rounded-lg p-3 text-left", row ? "min-h-16 items-center" : undefined, selected ? undefined : "hover:bg-[var(--surface-sunk)]", MOTION, FOCUS_RING), children: [mark !== undefined ? (mark) : (_jsx("span", { "aria-hidden": "true", className: cx("flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg", SURFACE.sunk, INK.muted), children: icon === undefined ? (_jsx("span", { className: "text-[length:var(--text-title,15px)]", children: name.trim().slice(0, 1).toUpperCase() })) : (_jsx("img", { src: icon, alt: "", className: "h-6 w-6 object-contain" })) })), _jsxs("span", { className: "flex min-w-0 flex-1 flex-col self-stretch", children: [_jsxs("span", { className: "flex items-baseline gap-2 pr-6", children: [_jsx("span", { className: cx("min-w-0 flex-1 truncate text-[length:var(--text-title,15px)]", INK.base), children: name }), version === undefined ? null : (_jsx("span", { className: cx("shrink-0 text-[length:var(--text-caption,11px)]", INK.faint), children: version }))] }), description === undefined ? null : (_jsx("span", { className: cx("mt-0.5 block text-[length:var(--text-label,12px)] leading-relaxed", INK.muted), children: description })), note === undefined ? null : (_jsx("span", { className: cx("mt-1 block text-[length:var(--text-caption,11px)]", INK.muted), children: note })), progress === undefined ? null : (_jsx("span", { className: "mt-2 block", children: progress })), _jsx("span", { className: cx("mt-auto block pt-2 text-[length:var(--text-caption,11px)]", status === "installed" ? INK.muted : INK.faint, status === "update" ? "text-[var(--accent)]" : undefined), children: STATUS_LABEL[status] })] })] }), action === undefined && details === undefined ? null : (_jsxs("div", { className: cx("pack-card-actions flex shrink-0 flex-wrap items-center gap-1.5", row
                    ? "self-center pr-2"
                    : "border-t border-[var(--hairline)] px-3 py-1.5"), children: [action, details] })), menu === undefined ? null : (_jsx("div", { className: "absolute right-1.5 top-1.5 shrink-0", children: menu }))] }));
}
//# sourceMappingURL=PackCard.js.map