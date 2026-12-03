import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useRef } from "react";
import { cx } from "./cx.js";
import { EDGE, INK, SURFACE } from "./tokens.js";
const PLACEMENT = {
    left: "inset-y-0 left-0 h-full border-r",
    right: "inset-y-0 right-0 h-full border-l",
    bottom: "inset-x-0 bottom-0 max-h-[85vh] w-full rounded-t-xl border-t",
};
export function OverlaySurface({ open, onClose, label, placement, widthClassName, header, description, footer, children, className, }) {
    // Radix restores focus on close, but capture the opener explicitly as well: a caller may
    // unmount the surface in the same render that closes it, and this target survives that.
    const restoreTo = useRef(null);
    const framed = header !== undefined || description !== undefined || footer !== undefined;
    return (_jsx(DialogPrimitive.Root, { open: open, onOpenChange: (next) => {
            if (!next)
                onClose();
        }, children: _jsxs(DialogPrimitive.Portal, { children: [_jsx(DialogPrimitive.Overlay, { className: "fixed inset-0 z-[70] bg-[color-mix(in_srgb,var(--ink)_30%,transparent)] backdrop-blur-[2px]" }), _jsxs(DialogPrimitive.Content, { ...(description === undefined ? { "aria-describedby": undefined } : {}), "aria-modal": "true", onOpenAutoFocus: () => {
                        restoreTo.current =
                            document.activeElement instanceof HTMLElement ? document.activeElement : null;
                    }, onCloseAutoFocus: (event) => {
                        event.preventDefault();
                        if (restoreTo.current?.isConnected === true)
                            restoreTo.current.focus();
                    }, className: cx("fixed z-[71] flex flex-col overflow-hidden border outline-none", SURFACE.base, EDGE.hairline, INK.base, PLACEMENT[placement], widthClassName, className), children: [_jsx(DialogPrimitive.Title, { asChild: true, children: _jsx("span", { className: "sr-only", children: label }) }), header === undefined && description === undefined ? null : (_jsxs("div", { className: cx("shrink-0 border-b px-5 py-4", EDGE.hairline), children: [header, description === undefined ? null : (_jsx(DialogPrimitive.Description, { className: cx(header === undefined ? undefined : "mt-1", "text-[length:var(--text-label,12px)] leading-relaxed", INK.muted), children: description }))] })), _jsx("div", { className: cx("min-h-0 flex-1 overflow-y-auto", framed ? undefined : "p-5"), children: children }), footer === undefined ? null : (_jsx("div", { className: cx("shrink-0 border-t px-5 py-3", EDGE.hairline), children: footer }))] })] }) }));
}
//# sourceMappingURL=OverlaySurface.js.map