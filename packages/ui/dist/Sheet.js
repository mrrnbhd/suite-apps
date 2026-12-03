import { jsx as _jsx } from "react/jsx-runtime";
import { OverlaySurface } from "./OverlaySurface.js";
export function Sheet({ open, onClose, label, header, description, footer, children, className, }) {
    return (_jsx(OverlaySurface, { open: open, onClose: onClose, label: label, placement: "bottom", header: header, description: description, footer: footer, className: className, children: children }));
}
//# sourceMappingURL=Sheet.js.map