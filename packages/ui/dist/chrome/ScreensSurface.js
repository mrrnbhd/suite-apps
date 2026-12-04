import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState, } from "react";
import { Button } from "../Button.js";
import { Drawer } from "../Drawer.js";
import { Sheet } from "../Sheet.js";
import { NoticeBar } from "./NoticeBar.js";
import { hasPackMark, PackMark } from "./PackMark.js";
import { SuiteMark } from "./SuiteMark.js";
const SIZES = ["1x1", "1x2", "2x1", "2x2", "full"];
function sizeLabel(size) {
    if (size === "full")
        return "Full row";
    if (size === "2x1")
        return "2 × 1";
    if (size === "1x2")
        return "1 × 2";
    if (size === "2x2")
        return "2 × 2";
    return "1 × 1";
}
function sizeCells(size) {
    if (size === "full")
        return { w: 4, h: 1 };
    if (size === "2x2")
        return { w: 2, h: 2 };
    if (size === "2x1")
        return { w: 2, h: 1 };
    if (size === "1x2")
        return { w: 1, h: 2 };
    return { w: 1, h: 1 };
}
function sizeForCells(w, h) {
    if (w >= 4)
        return "full";
    if (w >= 2 && h >= 2)
        return "2x2";
    if (w >= 2)
        return "2x1";
    if (h >= 2)
        return "1x2";
    return "1x1";
}
/** The spoken size, distinct from the glyph's multiplication sign. */
function sizeName(size) {
    if (size === "full")
        return "full row";
    if (size === "2x1")
        return "2 by 1";
    if (size === "1x2")
        return "1 by 2";
    if (size === "2x2")
        return "2 by 2";
    return "1 by 1";
}
function nextSize(size, dw, dh) {
    const cells = sizeCells(size);
    return sizeForCells(Math.max(1, Math.min(4, cells.w + dw)), Math.max(1, Math.min(2, cells.h + dh)));
}
/** Every registry id one placement draws, including the children of a row. */
function entryRegistryIds(entry) {
    if (entry.kind !== "row")
        return [entry.registryId];
    return entry.items.map((item) => item.widget.registryId);
}
/** The widget browser has its own query; it never reads the catalogue's search. */
function matchesWidgetQuery(choice, query) {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0)
        return true;
    return `${choice.title} ${choice.appId} ${choice.appName}`.toLowerCase().includes(needle);
}
/**
 * Place one tile on the four-cell grid.
 *
 * On a phone the layout is one column: x/y would stack every tile in row 1, so the
 * renderer lets the grid flow. The size class stays on the element, so a 1×2 tile is
 * still two rows tall there.
 */
function tileStyle(entry, narrow) {
    if (narrow || entry.x === undefined || entry.y === undefined)
        return undefined;
    return {
        gridColumn: `${entry.x + 1} / span ${entry.w ?? 1}`,
        gridRow: `${entry.y + 1} / span ${entry.h ?? 1}`,
    };
}
function firstFreeCell(entries, reserved) {
    const taken = new Set();
    let deepest = 0;
    const placements = [
        ...entries.map((entry) => ({
            x: entry.x ?? 0,
            y: entry.y ?? 0,
            w: entry.w ?? 1,
            h: entry.h ?? 1,
        })),
        ...(reserved === null ? [] : [reserved]),
    ];
    for (const entry of placements) {
        deepest = Math.max(deepest, entry.y + entry.h);
        for (let dy = 0; dy < entry.h; dy += 1) {
            for (let dx = 0; dx < entry.w; dx += 1) {
                taken.add(`${entry.y + dy}:${entry.x + dx}`);
            }
        }
    }
    for (let y = 0; y <= deepest; y += 1) {
        for (let x = 0; x < 4; x += 1) {
            if (!taken.has(`${y}:${x}`))
                return { x, y };
        }
    }
    return { x: 0, y: deepest };
}
function ActionButton({ label, onClick, className, disabled, ariaLabel, }) {
    return (_jsx("button", { type: "button", className: className === undefined ? "action" : `action ${className}`, disabled: disabled, "aria-label": ariaLabel, onClick: (event) => {
            event.stopPropagation();
            onClick();
        }, children: label }));
}
function SourceMark({ widget }) {
    if (widget.source === "host")
        return _jsx(SuiteMark, { size: "sm" });
    if (widget.appId !== null && hasPackMark(widget.appId)) {
        return _jsx(PackMark, { id: widget.appId, size: "sm" });
    }
    if (widget.appName !== null) {
        return (_jsx("span", { className: "widget-mark-fallback", "aria-hidden": "true", children: widget.appName.trim().slice(0, 1).toUpperCase() }));
    }
    return _jsx("span", { className: "widget-mark-fallback", "aria-hidden": "true" });
}
function AppWidgetBody({ widget }) {
    return (_jsxs(_Fragment, { children: [widget.fields.length === 0 ? (_jsx("p", { className: "widget-muted", children: "This widget declares no fields." })) : (_jsx("div", { className: "fields", children: widget.fields.map((field) => (_jsxs("div", { className: "field", children: [_jsx("span", { className: "field-label", children: field.label }), _jsx("span", { className: "pill", children: field.type }), field.required ? _jsx("span", { className: "pill pill-required", children: "required" }) : null] }, field.id))) })), widget.settings.length > 0 ? (_jsx("div", { className: "widget-settings", children: widget.settings.map((setting) => (_jsx("p", { className: "widget-muted", children: `${setting.label}: ${setting.value || "not set"}` }, setting.id))) })) : null, widget.unknownSettings.length > 0 ? (_jsx("p", { className: "widget-muted", children: `Saved settings this widget does not declare: ${widget.unknownSettings.join(", ")}.` })) : null, widget.issues.length > 0 ? (_jsx("p", { className: "card-warning", children: `Check this widget's settings: ${widget.issues.join("; ")}.` })) : null, widget.note !== null ? _jsx("p", { className: "widget-note", children: widget.note }) : null] }));
}
function WidgetBody({ widget, context, }) {
    if (widget.source === "host") {
        const hostWidget = context.renderHostWidget(widget);
        if (hostWidget !== null && hostWidget !== undefined)
            return hostWidget;
        return widget.note === null ? null : _jsx("p", { className: "widget-note", children: widget.note });
    }
    if (widget.source === "app")
        return _jsx(AppWidgetBody, { widget: widget });
    return (_jsxs(_Fragment, { children: [widget.note !== null ? _jsx("p", { className: "widget-note", children: widget.note }) : null, widget.unknownSettings.length > 0 ? (_jsx("p", { className: "widget-muted", children: `Saved settings kept with it: ${widget.unknownSettings.join(", ")}.` })) : null] }));
}
function rowTarget(row) {
    return {
        registryId: row.registryId,
        size: row.size,
        title: row.items.map((item) => item.widget.title).join(", ") || "Row",
        x: row.x,
        y: row.y,
        w: row.w,
        h: row.h,
    };
}
/** Delete, Escape and the arrow keys, shared by a flat tile and a row. */
function editKeyDown(event, target, context) {
    if (event.target !== event.currentTarget)
        return;
    if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        context.requestRemove(target);
        return;
    }
    if (event.key === "Escape") {
        event.preventDefault();
        context.select(null);
        return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        context.undo();
        return;
    }
    if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        context.select(target.registryId);
        return;
    }
    const step = event.shiftKey;
    if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (step)
            context.resizeByStep(target, -1, 0);
        else
            context.moveByCell(target, -1, 0);
    }
    else if (event.key === "ArrowRight") {
        event.preventDefault();
        if (step)
            context.resizeByStep(target, 1, 0);
        else
            context.moveByCell(target, 1, 0);
    }
    else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (step)
            context.resizeByStep(target, 0, -1);
        else
            context.moveByCell(target, 0, -1);
    }
    else if (event.key === "ArrowDown") {
        event.preventDefault();
        if (step)
            context.resizeByStep(target, 0, 1);
        else
            context.moveByCell(target, 0, 1);
    }
}
function FootprintBar({ target, context, }) {
    return (_jsxs("div", { className: "widget-bar", role: "toolbar", "aria-label": `Size for ${target.title}`, "data-widget-control": "true", onClick: (event) => event.stopPropagation(), onPointerDown: (event) => event.stopPropagation(), children: [SIZES.map((size) => (_jsx("button", { className: "widget-footprint", type: "button", "data-size": size, "aria-pressed": target.size === size, "aria-label": `Make ${target.title} ${sizeName(size)}`, title: sizeLabel(size), onClick: () => context.changeSize(target, size), children: _jsx("span", { "aria-hidden": "true" }) }, size))), _jsx("span", { className: "widget-bar-sep", "aria-hidden": "true" }), _jsx("button", { className: "widget-bar-action", type: "button", "aria-label": `Move ${target.title}`, onClick: () => context.openMoveSheet(target), children: "Move" }), context.canUndo ? (_jsx("button", { className: "widget-bar-action", type: "button", "aria-label": "Undo the last change", onClick: () => context.undo(), children: "Undo" })) : null, _jsx("button", { className: "widget-bar-action widget-bar-remove", type: "button", "aria-label": `Remove ${target.title} from Home`, onClick: () => context.requestRemove(target), children: "Remove" })] }));
}
function GripIcon() {
    return (_jsx("svg", { viewBox: "0 0 16 16", "aria-hidden": "true", focusable: "false", children: _jsxs("g", { fill: "currentColor", children: [_jsx("circle", { cx: "5", cy: "4", r: "1.15" }), _jsx("circle", { cx: "11", cy: "4", r: "1.15" }), _jsx("circle", { cx: "5", cy: "8", r: "1.15" }), _jsx("circle", { cx: "11", cy: "8", r: "1.15" }), _jsx("circle", { cx: "5", cy: "12", r: "1.15" }), _jsx("circle", { cx: "11", cy: "12", r: "1.15" })] }) }));
}
export function WidgetTile({ widget, context, embedded = false, rowWeight, }) {
    const tile = useRef(null);
    const { editing, narrow } = context;
    const selected = editing && !embedded && context.selectedId === widget.registryId;
    const appOpen = !editing && !embedded && widget.source === "app" && widget.appId !== null;
    const interactive = editing && !embedded;
    const sizeText = sizeName(widget.size);
    const sourceName = widget.source === "host" ? context.hostLabel : (widget.appName ?? (widget.source === "app" ? "App" : null));
    const label = embedded
        ? `${widget.title}, in a row`
        : editing
            ? `${widget.title}, ${sizeText}${selected ? ", selected" : ""}. Actions follow this tile.`
            : `${widget.title}, ${sourceName ?? "unknown"} widget, ${sizeText}.`;
    const style = (() => {
        const placed = tileStyle(widget, embedded || narrow);
        return rowWeight === undefined
            ? placed
            : { ...placed, "--row-weight": String(rowWeight) };
    })();
    return (
    // biome-ignore lint/a11y/useSemanticElements: the tile is a Screen section; an app tile is one press target and a fieldset would restyle it.
    _jsxs("section", { ref: tile, className: [
            "widget",
            `widget-${widget.size}`,
            `widget-${widget.source}`,
            embedded ? "widget-row-item" : null,
            editing ? "is-editing" : null,
            selected ? "is-selected" : null,
            appOpen ? "is-openable" : null,
        ]
            .filter((name) => name !== null)
            .join(" "), "data-registry-id": widget.registryId, "data-selected": selected ? "true" : undefined, role: "group", "aria-label": label, tabIndex: interactive ? 0 : undefined, style: style, onClick: editing && !embedded
            ? (event) => {
                if (event.target instanceof Element &&
                    event.target.closest("[data-widget-control='true']") !== null) {
                    return;
                }
                context.select(widget.registryId);
            }
            : undefined, onFocus: editing && !embedded
            ? () => {
                context.select(widget.registryId);
            }
            : undefined, onKeyDown: interactive ? (event) => editKeyDown(event, widget, context) : undefined, onPointerDown: editing && !embedded
            ? (event) => {
                if (event.target instanceof Element &&
                    event.target.closest("[data-widget-control='true'], button, input, select, textarea, a") !== null) {
                    return;
                }
                const node = tile.current;
                if (node !== null)
                    context.beginDrag(event, node, widget);
            }
            : undefined, children: [_jsxs("div", { className: "widget-head", children: [editing && !embedded ? (_jsx("span", { className: "widget-grip", "aria-hidden": "true", children: _jsx(GripIcon, {}) })) : null, _jsx(SourceMark, { widget: widget }), _jsx("h2", { className: "widget-title", children: widget.title }), sourceName === null ? null : _jsx("span", { className: "widget-source", children: sourceName }), widget.source === "unknown" ? _jsx("span", { className: "pill pill-refused", children: "unknown" }) : null] }), _jsx("div", { className: widget.source === "host" ? "widget-body apps-widget" : "widget-body", inert: editing, children: _jsx(WidgetBody, { widget: widget, context: context }) }), appOpen && widget.appId !== null ? (_jsx("button", { className: "widget-open", type: "button", "aria-label": `Open ${widget.title}${sourceName === null ? "" : ` in ${sourceName}`}`, onClick: () => {
                    if (widget.appId !== null)
                        context.actions.openPack(widget.appId);
                } })) : null, selected ? (_jsxs(_Fragment, { children: [_jsx("button", { className: "widget-remove", type: "button", tabIndex: -1, "aria-hidden": "true", title: `Remove ${widget.title} from Home`, "data-widget-control": "true", onClick: (event) => {
                            event.stopPropagation();
                            context.requestRemove(widget);
                        }, children: _jsx("svg", { viewBox: "0 0 16 16", "aria-hidden": "true", focusable: "false", children: _jsx("path", { d: "M4 8h8", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" }) }) }), _jsx("span", { className: "widget-resize", "aria-hidden": "true", "data-widget-control": "true", title: "Drag to resize", onPointerDown: (event) => {
                            event.stopPropagation();
                            const node = tile.current;
                            if (node !== null)
                                context.beginResize(event, node, widget);
                        } }), _jsx(FootprintBar, { target: widget, context: context })] })) : null, editing && !selected && !embedded ? (_jsx("span", { className: "widget-resize", "aria-hidden": "true", "data-widget-control": "true", title: "Drag to resize", onPointerDown: (event) => {
                    event.stopPropagation();
                    const node = tile.current;
                    if (node !== null)
                        context.beginResize(event, node, widget);
                } })) : null] }));
}
/** One row or carousel. The row is one placement and one edit target. */
export function RowTile({ row, context }) {
    const node = useRef(null);
    const { editing, narrow } = context;
    const target = rowTarget(row);
    const selected = editing && context.selectedId === row.registryId;
    return (
    // biome-ignore lint/a11y/useSemanticElements: the row is a Screen section, as the vanilla page drew it; a fieldset would restyle it.
    _jsxs("section", { ref: node, className: [
            "widget-row",
            `widget-${row.size}`,
            editing ? "is-editing" : null,
            selected ? "is-selected" : null,
        ]
            .filter((name) => name !== null)
            .join(" "), "data-registry-id": row.registryId, "data-layout": row.layout, "data-mode": row.mode, "data-selected": selected ? "true" : undefined, role: "group", "aria-label": `${target.title}, ${sizeName(row.size)}`, style: tileStyle(row, narrow), onClick: editing
            ? (event) => {
                if (event.target instanceof Element &&
                    event.target.closest("[data-widget-control='true']") !== null) {
                    return;
                }
                context.select(row.registryId);
            }
            : undefined, onPointerDown: editing
            ? (event) => {
                if (event.target instanceof Element &&
                    event.target.closest("[data-widget-control='true'], button, input, select, textarea, a") !== null) {
                    return;
                }
                const current = node.current;
                if (current !== null)
                    context.beginDrag(event, current, target);
            }
            : undefined, children: [_jsx("div", { className: "widget-row-track", role: "group", tabIndex: editing || row.mode === "scroll" || narrow ? 0 : undefined, "aria-label": editing ? `${target.title}, ${sizeName(row.size)}` : "Scrollable row of widgets", onFocus: editing ? () => context.select(row.registryId) : undefined, onKeyDown: editing ? (event) => editKeyDown(event, target, context) : undefined, children: row.items.map((item) => (_jsx(WidgetTile, { widget: item.widget, context: context, embedded: true, rowWeight: item.weight }, item.widget.registryId))) }), selected ? (_jsxs(_Fragment, { children: [_jsx("span", { className: "widget-resize", "aria-hidden": "true", "data-widget-control": "true", title: "Drag to resize", onPointerDown: (event) => {
                            event.stopPropagation();
                            const current = node.current;
                            if (current !== null)
                                context.beginResize(event, current, target);
                        } }), _jsx(FootprintBar, { target: target, context: context })] })) : editing ? (_jsx("span", { className: "widget-resize", "aria-hidden": "true", "data-widget-control": "true", title: "Drag to resize", onPointerDown: (event) => {
                    event.stopPropagation();
                    const current = node.current;
                    if (current !== null)
                        context.beginResize(event, current, target);
                } })) : null] }));
}
function AddChoices({ choices, query, onQuery, onAdd, full, limit, }) {
    const visible = choices.filter((choice) => matchesWidgetQuery(choice, query));
    const groups = [];
    for (const choice of visible) {
        const group = groups.find((candidate) => candidate.appName === choice.appName);
        if (group === undefined)
            groups.push({ appName: choice.appName, items: [choice] });
        else
            group.items.push(choice);
    }
    return (_jsxs(_Fragment, { children: [_jsxs("label", { className: "add-search", children: [_jsx("span", { className: "visually-hidden", children: "Search widgets" }), _jsx("input", { className: "field", type: "search", placeholder: "Search widgets\u2026", autoComplete: "off", spellCheck: false, autoFocus: true, value: query, onChange: (event) => onQuery(event.target.value), onKeyDown: (event) => {
                            if (event.key !== "Escape")
                                return;
                            event.preventDefault();
                            onQuery("");
                        } })] }), full ? (_jsx("p", { className: "add-note", role: "status", children: `Home has ${limit} widgets, the most a Screen holds. Remove one to add another.` })) : visible.length === 0 ? (_jsx("p", { className: "add-note", children: query.trim().length === 0
                    ? "Every available widget is already here."
                    : `No widget matches “${query.trim()}”.` })) : (_jsx("div", { className: "add-groups", children: groups.map((group) => (_jsxs("section", { className: "add-group", "aria-label": group.appName, children: [_jsx("h3", { children: group.appName }), group.items.map((choice) => (_jsxs("button", { className: "add-row", type: "button", "aria-label": `Add ${choice.title} ${choice.appName} ${sizeName(choice.size)}`, onClick: () => onAdd(choice), children: [_jsx("span", { className: "visually-hidden", children: "Add " }), choice.appId !== null && hasPackMark(choice.appId) ? (_jsx(PackMark, { id: choice.appId, size: "sm" })) : (_jsx("span", { className: "widget-mark-fallback", "aria-hidden": "true", children: choice.appName.trim().slice(0, 1).toUpperCase() })), _jsxs("span", { className: "add-row-text", children: [_jsx("span", { className: "add-row-title", children: choice.title }), " ", _jsx("span", { className: "add-row-app", children: choice.appName })] }), " ", _jsx("span", { className: "add-row-size", children: sizeName(choice.size) })] }, choice.registryId)))] }, group.appName))) })), _jsx("p", { className: "add-note add-source-note", children: "Widgets come from the apps on this device. Adding one does not move the app or its document." })] }));
}
function HomeEmpty({ packs, suggestions, onAddWidget, onBrowseApps, onInstallPack, onAddSuggestion, disabled, }) {
    const noApps = packs.length === 0;
    return (_jsxs("section", { className: "home-empty", "aria-label": "Empty Home", children: [_jsx("span", { className: "home-empty-mark", "aria-hidden": "true", children: _jsx("svg", { viewBox: "0 0 16 16", focusable: "false", children: _jsx("path", { d: "M8 3v10M3 8h10", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) }), _jsx("h2", { children: noApps ? "No apps are installed yet" : "There is room here" }), _jsx("p", { children: noApps
                    ? "Add an app from the catalogue, or install a signed file. Home stays quiet until you do."
                    : "Add a widget for what you check often, or open an app from the shelf above." }), _jsx("div", { className: "home-empty-actions", children: noApps ? (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "primary", onClick: onBrowseApps, children: "Add apps" }), _jsx(Button, { variant: "secondary", onClick: onInstallPack, children: "Install from a file\u2026" })] })) : (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "primary", disabled: disabled, onClick: onAddWidget, children: "Add a widget" }), _jsx(Button, { variant: "ghost", onClick: onBrowseApps, children: "Browse apps" })] })) }), noApps || suggestions.length === 0 ? null : (_jsx("div", { className: "home-suggestions", "aria-label": "Suggested widgets", children: suggestions.map((choice) => (_jsxs("button", { className: "home-suggestion", type: "button", "aria-label": `Add ${choice.title} ${choice.appName} ${sizeName(choice.size)}`, onClick: () => onAddSuggestion(choice), children: [_jsx("span", { className: "visually-hidden", children: "Add " }), choice.appId !== null && hasPackMark(choice.appId) ? (_jsx(PackMark, { id: choice.appId, size: "sm" })) : (_jsx("span", { className: "widget-mark-fallback", "aria-hidden": "true", children: choice.appName.trim().slice(0, 1).toUpperCase() })), _jsxs("span", { children: [_jsx("span", { className: "home-suggestion-title", children: choice.title }), " ", _jsx("span", { className: "home-suggestion-app", children: `${choice.appName} ${sizeName(choice.size)}` })] }), _jsx("span", { className: "home-suggestion-add", "aria-hidden": "true", children: _jsx("svg", { viewBox: "0 0 16 16", focusable: "false", children: _jsx("path", { d: "M8 3v10M3 8h10", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) })] }, choice.registryId))) }))] }));
}
function ScreenRow({ screen, screens, last, actions, }) {
    const [name, setName] = useState(screen.name);
    const replacement = useRef(null);
    useEffect(() => {
        setName(screen.name);
    }, [screen.name]);
    return (_jsxs("li", { className: "screen-row", "data-screen-id": screen.id, children: [_jsxs("div", { className: "screen-row-heading", children: [_jsx("span", { className: "screen-row-name", children: screen.name }), _jsxs("span", { className: "screen-badges", children: [screen.home ? _jsx("span", { className: "screen-badge", children: "Home" }) : null, screen.open ? _jsx("span", { className: "screen-badge", children: "Open" }) : null] })] }), _jsxs("div", { className: "screen-row-tools", children: [_jsx(ActionButton, { label: "Open", ariaLabel: `Open ${screen.name}`, disabled: screen.open, onClick: () => actions.openScreen(screen.id) }), _jsx(ActionButton, { label: "Set Home", ariaLabel: `Set Home: ${screen.name}`, disabled: screen.home, onClick: () => actions.setHomeScreen(screen.id) }), _jsx(ActionButton, { label: "Duplicate", ariaLabel: `Duplicate ${screen.name}`, onClick: () => actions.duplicateScreen(screen.id) }), _jsx(ActionButton, { label: "Export", ariaLabel: `Export ${screen.name} as a .screen file`, onClick: () => actions.exportScreen(screen.id) }), _jsx(ActionButton, { label: "Delete", className: "action-danger", disabled: last, ariaLabel: last
                            ? `Delete ${screen.name} (the last Screen cannot be deleted)`
                            : `Delete ${screen.name}`, onClick: () => actions.deleteScreen(screen.id, null) })] }), _jsxs("div", { className: "screen-rename", children: [_jsx("input", { className: "field screen-rename-input", value: name, maxLength: 120, "aria-label": `New name for ${screen.name}`, onChange: (event) => setName(event.target.value) }), _jsx(ActionButton, { label: "Rename", ariaLabel: `Rename ${screen.name}`, onClick: () => actions.renameScreen(screen.id, name) })] }), screen.home && !last ? (_jsxs("div", { className: "screen-replacement", children: [_jsx("p", { className: "screens-note", children: "Choose which Screen becomes Home before this one is deleted." }), _jsx("select", { ref: replacement, className: "screen-replacement-select", "aria-label": `New Home in place of ${screen.name}`, children: screens
                            .filter((choice) => choice.id !== screen.id)
                            .map((choice) => (_jsx("option", { value: choice.id, children: choice.name }, choice.id))) }), _jsx(ActionButton, { label: "Delete Home and use the chosen Screen", className: "action-danger", onClick: () => actions.deleteScreen(screen.id, replacement.current?.value ?? null) })] })) : null] }));
}
export function ScreensPanel({ screens, screenManagerNote, managing, newName, setName, newNameInput, actions, create, }) {
    const last = screens.length <= 1;
    return (_jsxs("section", { id: "screens-panel", className: "screens-panel", "aria-label": "Screens", hidden: !managing, children: [_jsx("p", { id: "screens-note", className: "screens-note", role: "status", "aria-live": "polite", hidden: screenManagerNote === null, children: screenManagerNote ?? "" }), _jsxs("ul", { id: "screens-list", className: "screens-list", children: [screens.map((screen) => (_jsx(ScreenRow, { screen: screen, screens: screens, last: last, actions: actions }, screen.id))), last ? (_jsx("li", { className: "screens-note", children: "This is the last Screen. The host keeps it so there is always a surface to add another on." })) : null] }), _jsxs("div", { className: "screen-create", children: [_jsx("label", { htmlFor: "screen-new-name", children: "New Screen name" }), _jsx("input", { id: "screen-new-name", className: "field", type: "text", maxLength: 120, ref: newNameInput, value: newName, onChange: (event) => setName(event.target.value) }), _jsx("button", { id: "create-screen", className: "action action-primary", type: "button", onClick: create, children: "Create Screen" }), _jsx("button", { id: "import-screen", className: "action", type: "button", onClick: () => actions.importScreen(), children: "Import .screen\u2026" })] })] }));
}
/**
 * The Screen composition: the header, the Screens manager, the add surface and the mosaic.
 *
 * It draws the host's snapshot and calls a callback. Home is a role, not a file name; the
 * host owns the Screen set, the placements and every registry id. Nothing here reads a
 * document or keeps one.
 */
export function ScreensSurface({ view, actions, hostLabel, renderHostWidget, }) {
    const { tabs, activeTabId, surface, firstRun } = view;
    const active = tabs.find((tab) => tab.id === activeTabId);
    const screenTab = active !== undefined && active.kind === "screen" ? active : null;
    const screen = screenTab === null ? undefined : view.screens.find((candidate) => candidate.id === screenTab.screenId);
    const visible = surface === "screen" && screenTab !== null && firstRun !== true;
    const available = screen?.available === true;
    const canEdit = visible && available;
    const [editing, setEditing] = useState(false);
    const [managingScreens, setManagingScreens] = useState(false);
    const [addOpen, setAddOpen] = useState(false);
    const [addQuery, setAddQuery] = useState("");
    const [selectedId, setSelectedId] = useState(null);
    const [moveSheetFor, setMoveSheetFor] = useState(null);
    const [removed, setRemoved] = useState(null);
    const [newScreenName, setNewScreenName] = useState("");
    const [composeFocus, setComposeFocus] = useState(false);
    const [announcement, setAnnouncement] = useState("");
    const [canUndo, setCanUndo] = useState(false);
    const removeTimer = useRef(null);
    const undoTimer = useRef(null);
    const grid = useRef(null);
    const newScreenInput = useRef(null);
    const lastCompose = useRef(0);
    const clearRemoved = () => {
        if (removeTimer.current !== null) {
            window.clearTimeout(removeTimer.current);
            removeTimer.current = null;
        }
        setRemoved(null);
    };
    const clearUndo = () => {
        if (undoTimer.current !== null) {
            window.clearTimeout(undoTimer.current);
            undoTimer.current = null;
        }
        setCanUndo(false);
    };
    const rememberUndo = () => {
        clearUndo();
        setCanUndo(true);
        undoTimer.current = window.setTimeout(() => {
            undoTimer.current = null;
            setCanUndo(false);
        }, 6000);
    };
    // Leaving the Screen (or an unavailable one) closes every transient surface.
    useEffect(() => {
        if (canEdit)
            return;
        setEditing(false);
        setManagingScreens(false);
        setAddOpen(false);
        setSelectedId(null);
        setMoveSheetFor(null);
        setRemoved(null);
    }, [canEdit]);
    // The picker's New screen: show the manager with the name field ready.
    useEffect(() => {
        if (view.compose === 0 || view.compose === lastCompose.current)
            return;
        lastCompose.current = view.compose;
        setManagingScreens(true);
        setEditing(false);
        setAddOpen(false);
        setComposeFocus(true);
    }, [view.compose]);
    useEffect(() => {
        if (!composeFocus || !managingScreens)
            return;
        setComposeFocus(false);
        newScreenInput.current?.focus();
    }, [composeFocus, managingScreens]);
    useEffect(() => {
        return () => {
            if (removeTimer.current !== null)
                window.clearTimeout(removeTimer.current);
            if (undoTimer.current !== null)
                window.clearTimeout(undoTimer.current);
        };
    }, []);
    // A host push can remove the selected placement; the bar must not point at nothing.
    useEffect(() => {
        if (selectedId === null || screen === undefined)
            return;
        const exists = screen.widgets.some((entry) => entry.registryId === selectedId);
        if (!exists)
            setSelectedId(null);
    }, [screen, selectedId]);
    useEffect(() => {
        if (addOpen)
            setAddQuery("");
    }, [addOpen]);
    const full = screen !== undefined && screen.placements >= screen.placementLimit;
    const announce = (message) => {
        setAnnouncement("");
        window.setTimeout(() => setAnnouncement(message), 0);
    };
    const requestRemove = (target) => {
        if (screen === undefined)
            return;
        void (async () => {
            const index = screen.widgets.findIndex((entry) => entry.registryId === target.registryId);
            const placed = index >= 0 && target.x !== undefined && target.y !== undefined;
            clearRemoved();
            clearUndo();
            const removedNow = await actions.removeWidget(target.registryId);
            if (!removedNow) {
                announce(`Could not remove ${target.title}.`);
                return;
            }
            setSelectedId(null);
            setMoveSheetFor(null);
            setRemoved({ target, index: placed ? index : -1, placed });
            announce(`Removed ${target.title}.`);
            if (placed) {
                removeTimer.current = window.setTimeout(() => {
                    removeTimer.current = null;
                    setRemoved(null);
                }, 6000);
            }
        })();
    };
    const undo = () => {
        void (async () => {
            const removedTarget = removed?.target;
            const changed = await actions.undoScreen();
            if (!changed) {
                clearRemoved();
                clearUndo();
                announce("There is nothing to undo.");
                return;
            }
            clearRemoved();
            clearUndo();
            announce(removedTarget === undefined ? "Undid the last change." : `Restored ${removedTarget.title}.`);
            if (removedTarget !== undefined)
                setSelectedId(removedTarget.registryId);
        })();
    };
    const add = (choice) => {
        void (async () => {
            clearRemoved();
            clearUndo();
            const added = await actions.addWidget(choice.registryId);
            if (!added) {
                announce(`Could not add ${choice.title}.`);
                return;
            }
            setAddOpen(false);
            setManagingScreens(false);
            setEditing(true);
            setSelectedId(choice.registryId);
            announce(`Added ${choice.title}.`);
        })();
    };
    const addFromSuggestion = (choice) => {
        add(choice);
    };
    const openAdd = () => {
        if (full) {
            announce(`Home has ${screen?.placementLimit ?? 64} widgets, the most a Screen holds. Remove one to add another.`);
            return;
        }
        setManagingScreens(false);
        setAddOpen(true);
    };
    const select = (registryId) => {
        if (!editing)
            return;
        setSelectedId(registryId);
    };
    // The proposal's A shortcut: open Add unless focus is in a text field.
    useEffect(() => {
        if (!canEdit || addOpen || managingScreens)
            return;
        const onKey = (event) => {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
                return;
            if (event.key.toLowerCase() !== "a")
                return;
            const focused = event.target;
            if (focused instanceof HTMLElement &&
                (focused.isContentEditable ||
                    ["INPUT", "TEXTAREA", "SELECT"].includes(focused.tagName))) {
                return;
            }
            event.preventDefault();
            openAdd();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [addOpen, canEdit, full, managingScreens, openAdd]);
    const placeAt = (target, x, y) => {
        const cells = sizeCells(target.size);
        const nextX = Math.max(0, Math.min(4 - cells.w, x));
        const nextY = Math.max(0, y);
        if (nextX === target.x && nextY === target.y)
            return;
        void (async () => {
            const moved = await actions.placeWidget(target.registryId, nextX, nextY);
            if (!moved) {
                announce(`Could not move ${target.title}.`);
                return;
            }
            clearRemoved();
            rememberUndo();
            announce(screen?.narrow === true
                ? `Moved ${target.title} to position ${nextY + 1}.`
                : `Moved ${target.title} to row ${nextY + 1}, column ${nextX + 1}.`);
        })();
    };
    const moveByCell = (target, dx, dy) => {
        if (screen?.narrow === true) {
            if (dy === 0)
                return;
            void (async () => {
                const moved = await actions.moveWidget(target.registryId, dy < 0 ? "earlier" : "later");
                if (!moved) {
                    announce(dy < 0 ? "This is the first tile." : "This is the last tile.");
                    return;
                }
                clearRemoved();
                rememberUndo();
                announce(`Moved ${target.title} ${dy < 0 ? "earlier" : "later"}.`);
            })();
            return;
        }
        const cells = sizeCells(target.size);
        if (dx < 0 && (target.x ?? 0) <= 0) {
            announce("No room to the left.");
            return;
        }
        if (dx > 0 && (target.x ?? 0) + cells.w >= 4) {
            announce("No room to the right.");
            return;
        }
        if (dy < 0 && (target.y ?? 0) <= 0) {
            announce("No room above.");
            return;
        }
        placeAt(target, (target.x ?? 0) + dx, (target.y ?? 0) + dy);
    };
    const resizeByStep = (target, dw, dh) => {
        if (dw === 0 && dh === 0)
            return;
        const size = nextSize(target.size, dw, dh);
        if (size === target.size)
            return;
        void (async () => {
            const resized = await actions.resizeWidget(target.registryId, size);
            if (!resized) {
                announce(`Could not resize ${target.title}.`);
                return;
            }
            clearRemoved();
            rememberUndo();
            announce(`Resized ${target.title} to ${sizeLabel(size)}.`);
        })();
    };
    const changeSize = (target, size) => {
        if (size === target.size)
            return;
        void (async () => {
            const resized = await actions.resizeWidget(target.registryId, size);
            if (!resized) {
                announce(`Could not resize ${target.title}.`);
                return;
            }
            clearRemoved();
            rememberUndo();
            announce(`Resized ${target.title} to ${sizeLabel(size)}.`);
        })();
    };
    const beginDrag = (event, tile, target) => {
        if (!editing || event.button !== 0)
            return;
        const surfaceElement = grid.current;
        if (surfaceElement === null)
            return;
        const rect = surfaceElement.getBoundingClientRect();
        if (rect.width === 0)
            return;
        const narrow = screen?.narrow === true;
        const rowGap = Number.parseFloat(getComputedStyle(surfaceElement).rowGap) || 14;
        const start = (clientX, clientY) => {
            const startX = clientX;
            const startY = clientY;
            let moved = false;
            const marker = document.createElement("div");
            marker.className = narrow ? "drop-marker drop-marker-narrow" : "drop-marker";
            marker.setAttribute("aria-hidden", "true");
            marker.textContent = "Drop here";
            surfaceElement.append(marker);
            tile.classList.add("dragging");
            let done = false;
            if (narrow) {
                let before = null;
                const move = (moveEvent) => {
                    if (Math.abs(moveEvent.clientX - startX) > 4 ||
                        Math.abs(moveEvent.clientY - startY) > 4) {
                        moved = true;
                    }
                    const tiles = [
                        ...surfaceElement.querySelectorAll(".widget:not(.widget-row-item), .widget-row"),
                    ].filter((candidate) => candidate !== tile);
                    let insertion = null;
                    for (const candidate of tiles) {
                        const box = candidate.getBoundingClientRect();
                        if (moveEvent.clientY < box.top + box.height / 2) {
                            insertion = candidate;
                            break;
                        }
                    }
                    before =
                        insertion?.dataset.registryId ??
                            null;
                    if (insertion === null)
                        surfaceElement.append(marker);
                    else
                        surfaceElement.insertBefore(marker, insertion);
                };
                const end = () => {
                    if (done)
                        return;
                    done = true;
                    window.removeEventListener("pointermove", move);
                    window.removeEventListener("pointerup", end);
                    window.removeEventListener("pointercancel", cancel);
                    window.removeEventListener("keydown", onKey);
                    marker.remove();
                    tile.classList.remove("dragging");
                    if (moved && before !== target.registryId) {
                        void (async () => {
                            const reordered = await actions.reorderWidget(target.registryId, before);
                            if (!reordered) {
                                announce(`Could not move ${target.title}.`);
                                return;
                            }
                            clearRemoved();
                            rememberUndo();
                            announce(`Moved ${target.title}.`);
                        })();
                    }
                };
                const cancel = () => {
                    if (done)
                        return;
                    done = true;
                    window.removeEventListener("pointermove", move);
                    window.removeEventListener("pointerup", end);
                    window.removeEventListener("pointercancel", cancel);
                    window.removeEventListener("keydown", onKey);
                    marker.remove();
                    tile.classList.remove("dragging");
                };
                const onKey = (keyEvent) => {
                    if (keyEvent.key !== "Escape")
                        return;
                    keyEvent.preventDefault();
                    cancel();
                };
                move(new PointerEvent("pointermove", { clientX, clientY }));
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", end);
                window.addEventListener("pointercancel", cancel);
                window.addEventListener("keydown", onKey);
                return;
            }
            const cellW = rect.width / 4;
            const cellH = tile.offsetHeight + rowGap;
            const w = target.w ?? 1;
            const h = target.h ?? 1;
            let drop = { x: target.x ?? 0, y: target.y ?? 0 };
            const moveWide = (moveEvent) => {
                if (Math.abs(moveEvent.clientX - startX) > 4 ||
                    Math.abs(moveEvent.clientY - startY) > 4) {
                    moved = true;
                }
                if (moved) {
                    tile.style.transform = `translate(${moveEvent.clientX - startX}px, ${moveEvent.clientY - startY}px)`;
                    tile.style.zIndex = "30";
                }
                const x = Math.max(0, Math.min(4 - w, Math.round((moveEvent.clientX - rect.left) / cellW)));
                const y = Math.max(0, Math.round((moveEvent.clientY - rect.top) / cellH));
                drop = { x, y };
                const overlaps = screen?.widgets.some((entry) => {
                    if (entry.registryId === target.registryId)
                        return false;
                    const entryW = entry.w ?? sizeCells(entry.size).w;
                    const entryH = entry.h ?? sizeCells(entry.size).h;
                    return ((entry.x ?? 0) < x + w &&
                        (entry.x ?? 0) + entryW > x &&
                        (entry.y ?? 0) < y + h &&
                        (entry.y ?? 0) + entryH > y);
                }) === true;
                marker.textContent = overlaps ? "Make room" : "Drop here";
                marker.style.gridColumn = `${x + 1} / span ${w}`;
                marker.style.gridRow = `${y + 1} / span ${h}`;
            };
            const onKeyWide = (keyEvent) => {
                if (keyEvent.key !== "Escape")
                    return;
                keyEvent.preventDefault();
                cancelWide();
            };
            const endWide = () => {
                if (done)
                    return;
                done = true;
                window.removeEventListener("pointermove", moveWide);
                window.removeEventListener("pointerup", endWide);
                window.removeEventListener("pointercancel", cancelWide);
                window.removeEventListener("keydown", onKeyWide);
                marker.remove();
                tile.classList.remove("dragging");
                tile.style.transform = "";
                tile.style.zIndex = "";
                if (moved && (drop.x !== (target.x ?? 0) || drop.y !== (target.y ?? 0))) {
                    void (async () => {
                        const placed = await actions.placeWidget(target.registryId, drop.x, drop.y);
                        if (!placed) {
                            announce(`Could not move ${target.title}.`);
                            return;
                        }
                        clearRemoved();
                        rememberUndo();
                        announce(`Moved ${target.title} to row ${drop.y + 1}, column ${drop.x + 1}.`);
                    })();
                }
            };
            const cancelWide = () => {
                if (done)
                    return;
                done = true;
                window.removeEventListener("pointermove", moveWide);
                window.removeEventListener("pointerup", endWide);
                window.removeEventListener("pointercancel", cancelWide);
                window.removeEventListener("keydown", onKeyWide);
                marker.remove();
                tile.classList.remove("dragging");
                tile.style.transform = "";
                tile.style.zIndex = "";
            };
            moveWide(new PointerEvent("pointermove", { clientX, clientY }));
            window.addEventListener("pointermove", moveWide);
            window.addEventListener("pointerup", endWide);
            window.addEventListener("pointercancel", cancelWide);
            window.addEventListener("keydown", onKeyWide);
        };
        if (event.pointerType === "touch") {
            const timer = window.setTimeout(() => start(event.clientX, event.clientY), 380);
            const cancel = () => window.clearTimeout(timer);
            window.addEventListener("pointerup", cancel, { once: true });
            window.addEventListener("pointercancel", cancel, { once: true });
        }
        else {
            start(event.clientX, event.clientY);
        }
        event.preventDefault();
    };
    const beginResize = (event, tile, target) => {
        if (!editing || event.button !== 0)
            return;
        const surfaceElement = grid.current;
        if (surfaceElement === null)
            return;
        const rect = surfaceElement.getBoundingClientRect();
        if (rect.width === 0)
            return;
        const narrow = screen?.narrow === true;
        const rowGap = Number.parseFloat(getComputedStyle(surfaceElement).rowGap) || 14;
        const cellW = rect.width / (narrow ? 1 : 4);
        const cellH = tile.offsetHeight + rowGap;
        const x = narrow ? 0 : (target.x ?? 0);
        const y = target.y ?? 0;
        const marker = document.createElement("div");
        marker.className = "drop-marker";
        marker.setAttribute("aria-hidden", "true");
        surfaceElement.append(marker);
        tile.classList.add("dragging");
        let size = target.size;
        let done = false;
        const move = (moveEvent) => {
            const w = narrow
                ? 1
                : Math.max(1, Math.min(4 - x, Math.round((moveEvent.clientX - rect.left) / cellW) - x));
            const h = Math.max(1, Math.min(2, Math.round((moveEvent.clientY - rect.top) / cellH) - y));
            size = sizeForCells(w, h);
            const targetCells = sizeCells(size);
            const targetX = Math.min(x, 4 - targetCells.w);
            const grows = targetCells.w * targetCells.h >=
                sizeCells(target.size).w * sizeCells(target.size).h;
            marker.textContent = `${sizeLabel(size)} · release to ${grows ? "grow" : "shrink"}`;
            marker.style.gridColumn = `${targetX + 1} / span ${targetCells.w}`;
            marker.style.gridRow = `${y + 1} / span ${targetCells.h}`;
        };
        const end = () => {
            if (done)
                return;
            done = true;
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", cancel);
            window.removeEventListener("keydown", onKey);
            marker.remove();
            tile.classList.remove("dragging");
            if (size !== target.size) {
                void (async () => {
                    const resized = await actions.resizeWidget(target.registryId, size);
                    if (!resized) {
                        announce(`Could not resize ${target.title}.`);
                        return;
                    }
                    clearRemoved();
                    rememberUndo();
                    announce(`Resized ${target.title} to ${sizeLabel(size)}.`);
                })();
            }
        };
        const cancel = () => {
            if (done)
                return;
            done = true;
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", cancel);
            window.removeEventListener("keydown", onKey);
            marker.remove();
            tile.classList.remove("dragging");
        };
        const onKey = (keyEvent) => {
            if (keyEvent.key !== "Escape")
                return;
            keyEvent.preventDefault();
            cancel();
        };
        move(new PointerEvent("pointermove", { clientX: event.clientX, clientY: event.clientY }));
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", cancel);
        window.addEventListener("keydown", onKey);
        event.preventDefault();
    };
    const context = {
        editing,
        narrow: screen?.narrow === true,
        selectedId,
        hostLabel,
        renderHostWidget,
        actions,
        canUndo,
        select,
        requestRemove,
        beginDrag,
        beginResize,
        moveByCell,
        resizeByStep,
        changeSize,
        openMoveSheet: (target) => setMoveSheetFor(target.registryId),
        undo,
    };
    const entries = screen?.widgets ?? [];
    const placed = new Set(entries.flatMap(entryRegistryIds));
    const choices = (screen?.choices ?? []).filter((candidate) => !placed.has(candidate.registryId));
    const suggestions = choices.filter((choice) => choice.source === "app").slice(0, 3);
    const apps = view.packs.length;
    const widgetCount = screen?.placements ?? 0;
    const homeEmpty = screen !== undefined &&
        screen.id === view.homeScreenId &&
        (entries.length === 0 ||
            entries.every((entry) => entry.kind === "widget" && entry.source === "host"));
    const addCell = screen !== undefined && screen.narrow !== true && !homeEmpty
        ? firstFreeCell(entries, removed !== null && removed.placed
            ? {
                x: removed.target.x ?? 0,
                y: removed.target.y ?? 0,
                w: sizeCells(removed.target.size).w,
                h: sizeCells(removed.target.size).h,
            }
            : null)
        : null;
    const moveEntity = moveSheetFor === null
        ? undefined
        : entries.find((entry) => entry.registryId === moveSheetFor);
    const moveWidget = moveEntity === undefined
        ? undefined
        : moveEntity.kind === "row"
            ? rowTarget(moveEntity)
            : moveEntity;
    const moveIndex = moveWidget === undefined
        ? -1
        : entries.findIndex((entry) => entry.registryId === moveWidget.registryId);
    const createScreen = () => {
        const name = newScreenName.trim();
        if (name.length === 0)
            return;
        actions.createScreen(name);
        setNewScreenName("");
    };
    const closeAdd = () => setAddOpen(false);
    const addBody = (_jsx("div", { className: "add-body", children: _jsx(AddChoices, { choices: choices, query: addQuery, onQuery: setAddQuery, onAdd: add, full: full, limit: screen?.placementLimit ?? 64 }) }));
    const addHeader = (_jsxs("div", { className: "add-head", children: [_jsx("h2", { children: "Add a widget" }), _jsx(Button, { variant: "ghost", size: "sm", onClick: closeAdd, children: "Close" })] }));
    return (_jsxs("section", { id: "screen", className: "screen", "aria-label": "Screen", hidden: !visible, children: [_jsx("p", { className: "visually-hidden", role: "status", "aria-live": "polite", children: announcement }), _jsxs("header", { className: "screen-head", children: [_jsxs("div", { className: "screen-title", children: [_jsx("h1", { id: "screen-name", children: screen ? screen.name : (screenTab?.title ?? "") }), _jsx("p", { className: "screen-meta", children: `${widgetCount} ${widgetCount === 1 ? "widget" : "widgets"} · ${apps} ${apps === 1 ? "app" : "apps"}` }), editing ? (_jsx("p", { className: "screen-hint", children: screen?.narrow === true
                                    ? "Hold a widget to move it. Pull a corner to resize."
                                    : "Drag to move. Pull a corner to resize. Delete removes." })) : null] }), _jsxs("div", { className: "screen-actions", children: [_jsx(Button, { variant: "secondary", disabled: !available || full, title: full
                                    ? `Home has ${screen?.placementLimit ?? 64} widgets, the most a Screen holds. Remove one to add another.`
                                    : undefined, onClick: openAdd, children: "Add widget" }), _jsx("button", { id: "screens-toggle", className: "edit-toggle", type: "button", "aria-expanded": managingScreens, hidden: !available, onClick: () => {
                                    setManagingScreens(!managingScreens);
                                    setEditing(false);
                                    setAddOpen(false);
                                    setSelectedId(null);
                                    setMoveSheetFor(null);
                                }, children: managingScreens ? "Done" : "Screens" }), _jsx("button", { id: "edit-toggle", className: "edit-toggle", type: "button", "aria-pressed": editing, hidden: !available, onClick: () => {
                                    const next = !editing;
                                    setEditing(next);
                                    setManagingScreens(false);
                                    setAddOpen(false);
                                    setSelectedId(null);
                                    setMoveSheetFor(null);
                                    if (!next)
                                        clearRemoved();
                                }, children: editing ? "Done" : "Edit" })] })] }), _jsx(NoticeBar, { id: "notice", message: view.notice }), _jsx(ScreensPanel, { screens: view.screenList, screenManagerNote: view.screenManagerNote, managing: managingScreens && canEdit, newName: newScreenName, setName: setNewScreenName, newNameInput: newScreenInput, actions: actions, create: createScreen }), _jsx(NoticeBar, { id: "reminder-status", message: view.reminderStatus }), _jsx("div", { id: "widgets", className: "widgets", "data-narrow": screen?.narrow === true ? "true" : "false", "data-editing": editing ? "true" : "false", ref: grid, children: screen === undefined || !screen.available ? (_jsx("p", { className: "empty", children: `${screenTab?.title ?? "This tab"} is not a screen this build has. The tab is kept so you can close it.` })) : (_jsxs(_Fragment, { children: [entries.map((entry, index) => {
                            const gap = removed !== null && removed.placed && removed.index === index ? (_jsxs("div", { className: `widget widget-removed widget-${removed.target.size}`, style: tileStyle(removed.target, screen.narrow), role: "group", "aria-label": `${removed.target.title} removed`, children: [_jsx("p", { children: `${removed.target.title} removed` }), _jsx(Button, { variant: "ghost", size: "sm", onClick: undo, children: "Undo" })] }, `removed:${removed.target.registryId}`)) : null;
                            const key = entry.kind === "row"
                                ? `row:${entry.y}:${entry.x}:${entry.items.map((item) => item.widget.registryId).join(",")}`
                                : entry.registryId;
                            return (_jsxs(FragmentWithGap, { children: [gap, entry.kind === "row" ? (_jsx(RowTile, { row: entry, context: context })) : (_jsx(WidgetTile, { widget: entry, context: context }))] }, key));
                        }), removed !== null && removed.placed && removed.index >= entries.length ? (_jsxs("div", { className: `widget widget-removed widget-${removed.target.size}`, style: tileStyle(removed.target, screen.narrow), role: "group", "aria-label": `${removed.target.title} removed`, children: [_jsx("p", { children: `${removed.target.title} removed` }), _jsx(Button, { variant: "ghost", size: "sm", onClick: undo, children: "Undo" })] })) : null, removed !== null && !removed.placed ? (_jsxs("div", { className: "removed-bar", role: "status", children: [`${removed.target.title} removed.`, _jsx(Button, { variant: "ghost", size: "sm", onClick: undo, children: "Undo" })] })) : null, homeEmpty ? (_jsx(HomeEmpty, { packs: view.packs, suggestions: suggestions, onAddWidget: openAdd, onBrowseApps: actions.openCatalogue, onInstallPack: actions.installPack, onAddSuggestion: addFromSuggestion, disabled: full })) : (_jsxs(_Fragment, { children: [screen.widgets.length === 0 ? (_jsx("p", { className: "empty", children: "This Screen has no widgets. Choose Edit to add one." })) : null, _jsxs("button", { className: "add-slot", type: "button", disabled: full, "aria-label": full ? "Home is full. Remove one to add another." : "Add widget", style: addCell === null
                                        ? undefined
                                        : { gridColumn: `${addCell.x + 1}`, gridRow: `${addCell.y + 1}` }, onClick: openAdd, children: [_jsx("span", { className: "add-slot-plus", "aria-hidden": "true", children: _jsx("svg", { viewBox: "0 0 16 16", focusable: "false", children: _jsx("path", { d: "M8 3v10M3 8h10", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) }), _jsx("span", { children: full ? "Home is full" : "Add widget" }), full ? _jsx("small", { children: "Remove one to add another." }) : null] })] }))] })) }), screen?.narrow === true ? (_jsx(Sheet, { open: addOpen, onClose: closeAdd, label: "Add a widget", header: addHeader, className: "add-sheet host-chrome", children: addBody })) : (_jsx(Drawer, { open: addOpen, onClose: closeAdd, label: "Add a widget", side: "right", size: "lg", header: addHeader, className: "add-drawer host-chrome", children: addBody })), _jsx(Sheet, { open: moveWidget !== undefined, onClose: () => setMoveSheetFor(null), label: moveWidget === undefined ? "Move widget" : `Move ${moveWidget.title}`, className: "host-chrome", header: _jsxs("div", { className: "add-head", children: [_jsx("h2", { children: moveWidget === undefined ? "Move widget" : `Move ${moveWidget.title}` }), _jsx(Button, { variant: "ghost", size: "sm", onClick: () => setMoveSheetFor(null), children: "Close" })] }), footer: _jsx(Button, { variant: "primary", onClick: () => setMoveSheetFor(null), children: "Done" }), children: moveWidget === undefined ? null : (_jsxs("div", { className: "move-sheet-body", children: [_jsx("p", { children: screen?.narrow === true
                                ? `Position ${moveIndex + 1} of ${entries.length}.`
                                : `Row ${(moveWidget.y ?? 0) + 1}, column ${(moveWidget.x ?? 0) + 1}.` }), _jsxs("div", { className: "move-grid", role: "group", "aria-label": `Move ${moveWidget.title}`, children: [_jsx(Button, { variant: "secondary", disabled: screen?.narrow === true ? moveIndex <= 0 : (moveWidget.y ?? 0) <= 0, onClick: () => {
                                        if (screen?.narrow === true)
                                            moveByCell(moveWidget, 0, -1);
                                        else
                                            placeAt(moveWidget, moveWidget.x ?? 0, (moveWidget.y ?? 0) - 1);
                                    }, children: "Move up" }), _jsx(Button, { variant: "secondary", disabled: screen?.narrow === true
                                        ? moveIndex < 0 || moveIndex >= entries.length - 1
                                        : (moveWidget.y ?? 0) >= 64, onClick: () => {
                                        if (screen?.narrow === true)
                                            moveByCell(moveWidget, 0, 1);
                                        else
                                            placeAt(moveWidget, moveWidget.x ?? 0, (moveWidget.y ?? 0) + 1);
                                    }, children: "Move down" }), _jsx(Button, { variant: "secondary", disabled: screen?.narrow === true || (moveWidget.x ?? 0) <= 0, onClick: () => placeAt(moveWidget, (moveWidget.x ?? 0) - 1, moveWidget.y ?? 0), children: "Move left" }), _jsx(Button, { variant: "secondary", disabled: screen?.narrow === true || (moveWidget.x ?? 0) + sizeCells(moveWidget.size).w >= 4, onClick: () => placeAt(moveWidget, (moveWidget.x ?? 0) + 1, moveWidget.y ?? 0), children: "Move right" })] })] })) })] }));
}
/** A keyed fragment wrapper so a removed gap can sit before its old position. */
function FragmentWithGap({ children }) {
    return _jsx(_Fragment, { children: children });
}
//# sourceMappingURL=ScreensSurface.js.map