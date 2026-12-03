import { jsx as _jsx } from "react/jsx-runtime";
import { OverlaySurface } from "./OverlaySurface.js";
const WIDTHS = {
    sm: "w-[min(16rem,85vw)]",
    md: "w-[min(20rem,85vw)]",
    lg: "w-[min(24rem,85vw)]",
};
export function Drawer({ open, onClose, label, side = "left", size = "md", header, description, footer, children, className, }) {
    return (_jsx(OverlaySurface, { open: open, onClose: onClose, label: label, placement: side, widthClassName: WIDTHS[size], header: header, description: description, footer: footer, className: className, children: children }));
}
//# sourceMappingURL=Drawer.js.map