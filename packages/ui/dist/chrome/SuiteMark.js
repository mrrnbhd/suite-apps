import { jsx as _jsx } from "react/jsx-runtime";
import { cx } from "../cx.js";
import { SUITE_MARK_PATH, SUITE_MARK_VIEW_BOX } from "./suiteMarkData.js";
const SIZES = {
    sm: { tile: "h-6 w-6", radius: "rounded-sm" },
    md: { tile: "h-7 w-7", radius: "rounded-md" },
    lg: { tile: "h-12 w-12", radius: "rounded-xl" },
};
export function SuiteMark({ size = "md", label }) {
    const { tile, radius } = SIZES[size];
    const named = label !== undefined;
    return (_jsx("span", { "data-testid": "suite-mark", className: cx("inline-flex shrink-0 items-center justify-center", tile, radius, "bg-[var(--suite-mark-tile)] text-[var(--suite-mark-ink)]"), ...(named ? { role: "img", "aria-label": label } : { "aria-hidden": true }), children: _jsx("svg", { viewBox: SUITE_MARK_VIEW_BOX, className: "h-[57.4%] w-full", fill: "currentColor", "aria-hidden": "true", focusable: "false", children: _jsx("path", { d: SUITE_MARK_PATH }) }) }));
}
//# sourceMappingURL=SuiteMark.js.map