import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Button } from "../Button.js";
import { hasPackMark, PackMark } from "./PackMark.js";
function initial(name) {
    return name.trim().slice(0, 1).toUpperCase() || "?";
}
function AppTile({ pack, onOpen }) {
    return (_jsxs("button", { className: "app-shelf-tile", type: "button", "aria-label": `Open ${pack.name}`, onClick: () => onOpen(pack.id), "data-pack-id": pack.id, children: [hasPackMark(pack.id) ? (_jsx(PackMark, { id: pack.id, size: "xl" })) : (_jsx("span", { className: "app-shelf-mark app-shelf-fallback", "data-initial": initial(pack.name), "aria-hidden": "true" })), _jsx("span", { className: "app-shelf-name", children: pack.name })] }));
}
function PlusMark({ children }) {
    return (_jsx("span", { className: "app-shelf-mark app-shelf-plus", "aria-hidden": "true", children: children }));
}
export function AppShelf({ packs, onOpen, onAddApps, onAddPack, onError, "data-testid": testId = "app-shelf", }) {
    const addFromFile = () => {
        if (onAddPack === undefined)
            return;
        void Promise.resolve(onAddPack()).catch((error) => onError?.(error));
    };
    return (_jsxs("div", { className: "app-shelf", "data-testid": testId, role: "group", "aria-label": `Apps shelf, ${packs.length} ${packs.length === 1 ? "app" : "apps"}`, children: [_jsxs("div", { className: "app-shelf-bar", children: [_jsx("span", { className: "app-shelf-count", children: packs.length === 0 ? "No apps" : `${packs.length} installed` }), packs.length === 0 ? null : (_jsx(Button, { variant: "ghost", onClick: onAddApps, children: "Add apps" }))] }), packs.length === 0 ? (_jsxs("div", { className: "app-shelf-empty", children: [_jsxs("p", { children: [_jsx("strong", { children: "No apps yet" }), _jsx("span", { children: "Add one to put it on this shelf." })] }), _jsxs("div", { className: "app-shelf-empty-actions", children: [_jsx(Button, { variant: "secondary", onClick: onAddApps, children: "Add apps" }), onAddPack === undefined ? null : (_jsx(Button, { variant: "ghost", onClick: addFromFile, children: "Install from a file\u2026" }))] })] })) : (_jsxs("div", { className: "app-shelf-grid", children: [packs.map((pack) => (_jsx(AppTile, { pack: pack, onOpen: onOpen }, pack.id))), _jsxs("button", { className: "app-shelf-tile app-shelf-add", type: "button", "aria-label": "Add apps from the catalogue", onClick: onAddApps, children: [_jsx(PlusMark, { children: _jsx("svg", { viewBox: "0 0 16 16", "aria-hidden": "true", focusable: "false", children: _jsx("path", { d: "M8 3v10M3 8h10", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) }), _jsx("span", { className: "app-shelf-name", children: "Add apps" })] })] }))] }));
}
//# sourceMappingURL=AppShelf.js.map