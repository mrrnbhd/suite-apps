import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { Button } from "./Button.js";
import { cx } from "./cx.js";
import { EDGE } from "./tokens.js";
import { useViewport } from "./viewport.js";
export function MasterDetail({ master, detail, placeholder, onBack, backLabel = "Back", layout = "auto", className, ...props }) {
    const viewport = useViewport();
    const single = layout === "single" || (layout === "auto" && viewport === "phone");
    const open = detail !== undefined;
    if (single) {
        return (_jsx("div", { "data-layout": "single", "data-detail-open": open ? "true" : undefined, className: cx("flex h-full min-h-0 flex-col", className), ...props, children: open ? (_jsxs(_Fragment, { children: [_jsx("div", { className: cx("shrink-0 border-b px-3 py-2", EDGE.hairline), children: _jsx(Button, { variant: "ghost", size: "md", icon: "\u2190", onClick: onBack, children: backLabel }) }), _jsx("div", { "data-pane": "detail", className: "min-h-0 flex-1 overflow-y-auto", children: detail })] })) : (_jsx("div", { "data-pane": "master", className: "min-h-0 flex-1 overflow-y-auto", children: master })) }));
    }
    return (_jsxs("div", { "data-layout": "split", className: cx("flex h-full min-h-0", className), ...props, children: [_jsx("div", { "data-pane": "master", className: cx("min-h-0 w-[var(--master-detail-width,20rem)] shrink-0 overflow-y-auto border-r", EDGE.hairline), children: master }), _jsx("div", { "data-pane": "detail", className: "min-h-0 min-w-0 flex-1 overflow-y-auto", children: detail ?? placeholder ?? null })] }));
}
//# sourceMappingURL=MasterDetail.js.map