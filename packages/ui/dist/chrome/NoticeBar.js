import { jsx as _jsx } from "react/jsx-runtime";
export function NoticeBar({ id, message, className = "notice" }) {
    return (_jsx("p", { id: id, className: className, role: "status", "aria-live": "polite", hidden: message === null, children: message ?? "" }));
}
//# sourceMappingURL=NoticeBar.js.map