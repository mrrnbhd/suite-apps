import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState, } from "react";
import { NoticeBar } from "./NoticeBar.js";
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
function nextSize(size) {
    const index = SIZES.indexOf(size);
    return SIZES[(index + 1) % SIZES.length] ?? "1x1";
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
 * On a phone the layout is one column and every entry reports x/y 0; positioning there
 * would stack them all in row 1, so the renderer lets the grid flow instead.
 */
function tileStyle(entry, narrow) {
    if (narrow || entry.x === undefined || entry.y === undefined)
        return undefined;
    return {
        gridColumn: `${entry.x + 1} / span ${entry.w ?? 1}`,
        gridRow: `${entry.y + 1} / span ${entry.h ?? 1}`,
    };
}
function ActionButton({ label, onClick, className, disabled, ariaLabel, }) {
    return (_jsx("button", { type: "button", className: className === undefined ? "action" : `action ${className}`, disabled: disabled, "aria-label": ariaLabel, onClick: (event) => {
            event.stopPropagation();
            onClick();
        }, children: label }));
}
function AppWidgetBody({ widget }) {
    return (_jsxs(_Fragment, { children: [_jsx("p", { className: "widget-meta", children: `From ${widget.appName}` }), widget.fields.length === 0 ? (_jsx("p", { className: "widget-muted", children: "This widget declares no fields." })) : (_jsx("div", { className: "fields", children: widget.fields.map((field) => (_jsxs("div", { className: "field", children: [_jsx("span", { className: "field-label", children: field.label }), _jsx("span", { className: "pill", children: field.type }), field.required ? _jsx("span", { className: "pill pill-required", children: "required" }) : null] }, field.id))) })), widget.settings.length > 0 ? (_jsx("div", { className: "widget-settings", children: widget.settings.map((setting) => (_jsx("p", { className: "widget-muted", children: `${setting.label}: ${setting.value || "not set"}` }, setting.id))) })) : null, widget.unknownSettings.length > 0 ? (_jsx("p", { className: "widget-muted", children: `Saved settings this widget does not declare: ${widget.unknownSettings.join(", ")}.` })) : null, widget.issues.length > 0 ? (_jsx("p", { className: "card-warning", children: `Check this widget's settings: ${widget.issues.join("; ")}.` })) : null, widget.note !== null ? _jsx("p", { className: "widget-note", children: widget.note }) : null] }));
}
function WidgetBody({ widget, context, }) {
    if (widget.source === "host") {
        const hostWidget = context.renderHostWidget(widget);
        if (hostWidget !== null && hostWidget !== undefined) {
            return _jsx("div", { className: "widget-body apps-widget", children: hostWidget });
        }
        return (_jsx("div", { className: "widget-body", children: widget.note !== null ? _jsx("p", { className: "widget-note", children: widget.note }) : null }));
    }
    if (widget.source === "app") {
        return (_jsx("div", { className: "widget-body", children: _jsx(AppWidgetBody, { widget: widget }) }));
    }
    return (_jsxs("div", { className: "widget-body", children: [widget.note !== null ? _jsx("p", { className: "widget-note", children: widget.note }) : null, widget.unknownSettings.length > 0 ? (_jsx("p", { className: "widget-muted", children: `Saved settings kept with it: ${widget.unknownSettings.join(", ")}.` })) : null] }));
}
export function WidgetTile({ widget, index, total, context, embedded = false, rowWeight, }) {
    const tile = useRef(null);
    const { editing, narrow } = context;
    const pending = context.pendingRemove === widget.registryId;
    const label = embedded
        ? `${widget.title}, in a row`
        : `${widget.title}, ${sizeLabel(widget.size)}`;
    const style = (() => {
        const placed = tileStyle(widget, embedded || narrow);
        return rowWeight === undefined
            ? placed
            : { ...placed, "--row-weight": String(rowWeight) };
    })();
    return (
    // biome-ignore lint/a11y/useSemanticElements: the tile is a Screen section, as the vanilla page drew it; a fieldset would restyle it.
    _jsxs("section", { ref: tile, className: [
            "widget",
            `widget-${widget.size}`,
            `widget-${widget.source}`,
            embedded ? "widget-row-item" : null,
        ]
            .filter((name) => name !== null)
            .join(" "), "data-registry-id": widget.registryId, role: "group", "aria-label": label, tabIndex: editing ? 0 : undefined, style: style, onKeyDown: (event) => {
            if (event.target !== event.currentTarget)
                return;
            if (event.key === "Delete") {
                event.preventDefault();
                context.requestRemove(widget.registryId);
                return;
            }
            if (embedded)
                return;
            if (event.key === "ArrowUp") {
                event.preventDefault();
                context.actions.moveWidget(widget.registryId, "earlier");
            }
            else if (event.key === "ArrowDown") {
                event.preventDefault();
                context.actions.moveWidget(widget.registryId, "later");
            }
            else if (event.key === "ArrowLeft") {
                event.preventDefault();
                const current = SIZES.indexOf(widget.size);
                const previous = SIZES[(current - 1 + SIZES.length) % SIZES.length] ?? "1x1";
                context.actions.resizeWidget(widget.registryId, previous);
            }
            else if (event.key === "ArrowRight") {
                event.preventDefault();
                context.actions.resizeWidget(widget.registryId, nextSize(widget.size));
            }
        }, children: [_jsxs("div", { className: "widget-head", children: [_jsx("h2", { className: "widget-title", children: widget.title }), widget.source === "host" ? (_jsx("span", { className: "pill pill-host", children: context.hostLabel })) : null, widget.source === "app" && widget.appName !== null ? (_jsx("span", { className: "pill", children: widget.appName })) : null, widget.source === "unknown" ? _jsx("span", { className: "pill pill-refused", children: "unknown" }) : null, _jsx("span", { className: "widget-size", children: sizeLabel(widget.size) })] }), _jsx(WidgetBody, { widget: widget, context: context }), editing ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "widget-edit", children: [embedded ? null : (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: "action widget-drag", "aria-label": `Move ${widget.title}`, title: "Drag to move", onClick: (event) => event.stopPropagation(), onPointerDown: (event) => {
                                            const node = tile.current;
                                            if (node !== null)
                                                context.beginDrag(event, node, widget);
                                        }, children: "\u28ff" }), _jsx(ActionButton, { label: "Move earlier", disabled: index === 0, onClick: () => context.actions.moveWidget(widget.registryId, "earlier") }), _jsx(ActionButton, { label: "Move later", disabled: index === total - 1, onClick: () => context.actions.moveWidget(widget.registryId, "later") }), _jsx("select", { className: "widget-size-select", "aria-label": `Size for ${widget.title}`, value: widget.size, onChange: (event) => context.actions.resizeWidget(widget.registryId, event.target.value), children: SIZES.map((optionSize) => (_jsx("option", { value: optionSize, children: sizeLabel(optionSize) }, optionSize))) })] })), _jsx(ActionButton, { label: pending ? "Remove?" : "Remove", className: pending ? "action-danger action-confirm" : "action-danger", onClick: () => context.requestRemove(widget.registryId) })] }), embedded ? null : (_jsx("div", { className: "widget-resize", "aria-hidden": "true", title: "Drag to resize", onPointerDown: (event) => {
                            const node = tile.current;
                            if (node !== null)
                                context.beginResize(event, node, widget);
                        } }))] })) : null] }));
}
/**
 * Draw one row or carousel.
 *
 * The children are ordinary widget tiles in document order, so keyboard and screen
 * reader order are the visual order and no child traps focus.
 */
function RowTile({ row, context }) {
    return (
    // biome-ignore lint/a11y/useSemanticElements: the row is a Screen section, as the vanilla page drew it; a fieldset would restyle it.
    _jsx("section", { className: `widget-row widget-${row.size}`, "data-layout": row.layout, "data-mode": row.mode, role: "group", "aria-label": `Row of ${row.items.length} widgets`, style: tileStyle(row, context.narrow), children: _jsx("div", { className: "widget-row-track", ...(row.mode === "scroll" || context.narrow
                ? { role: "group", tabIndex: 0, "aria-label": "Scrollable row of widgets" }
                : {}), children: row.items.map((item) => (_jsx(WidgetTile, { widget: item.widget, index: 0, total: 0, context: context, embedded: true, rowWeight: item.weight }, item.widget.registryId))) }) }));
}
function HomeEmpty({ packs, actions, }) {
    const first = packs.find((pack) => pack.id === "canvas") ?? packs[0] ?? null;
    return (_jsxs("section", { className: "home-empty", "aria-label": "Empty Home", children: [_jsx("p", { className: "eyebrow", children: "Home" }), _jsx("h2", { children: "A clean start." }), _jsx("p", { className: "lede", children: first === null
                    ? "No apps are installed yet. Add one, then make a document or add a widget."
                    : "Your apps are installed. Open one to make a document, or add a new widget." }), _jsx("div", { className: "home-empty-actions", children: first === null ? (_jsxs(_Fragment, { children: [_jsx(ActionButton, { label: "Install from a file\u2026", className: "action-primary", onClick: () => actions.installPack() }), _jsx(ActionButton, { label: "Choose an app", onClick: () => actions.newTab() })] })) : (_jsxs(_Fragment, { children: [_jsx(ActionButton, { label: `Open ${first.name}`, className: "action-primary", onClick: () => actions.openPack(first.id) }), _jsx(ActionButton, { label: "Create a document", onClick: () => actions.newDocument(first.id) }), _jsx(ActionButton, { label: "Choose an app", onClick: () => actions.newTab() })] })) })] }));
}
function ScreenRow({ screen, screens, last, actions, }) {
    const [name, setName] = useState(screen.name);
    const replacement = useRef(null);
    // A host push rewrote the field before; keep that so a refused rename does not look applied.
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
 * The Screen composition: the header, the Screens manager, the edit surface and the
 * widget grid.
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
    const [widgetQuery, setWidgetQuery] = useState("");
    const [newScreenName, setNewScreenName] = useState("");
    const [pendingRemove, setPendingRemove] = useState(null);
    const [composeFocus, setComposeFocus] = useState(false);
    const removeTimer = useRef(null);
    const grid = useRef(null);
    const newScreenInput = useRef(null);
    const choice = useRef(null);
    const lastCompose = useRef(0);
    // Leaving the Screen (or an unavailable one) closes the edit surfaces, as before.
    useEffect(() => {
        if (canEdit)
            return;
        setEditing(false);
        setManagingScreens(false);
    }, [canEdit]);
    // The picker's New screen: show the manager with the name field ready.
    useEffect(() => {
        if (view.compose === 0 || view.compose === lastCompose.current)
            return;
        lastCompose.current = view.compose;
        setManagingScreens(true);
        setEditing(false);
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
        };
    }, []);
    /** Remove asks once: a second press within four seconds is the confirmation. */
    const requestRemove = (registryId) => {
        if (removeTimer.current !== null)
            window.clearTimeout(removeTimer.current);
        if (pendingRemove === registryId) {
            setPendingRemove(null);
            actions.removeWidget(registryId);
            return;
        }
        setPendingRemove(registryId);
        removeTimer.current = window.setTimeout(() => setPendingRemove(null), 4000);
    };
    const beginDrag = (event, tile, widget) => {
        if (!editing || event.button !== 0)
            return;
        const surfaceElement = grid.current;
        if (surfaceElement === null || screen?.narrow === true)
            return;
        const rect = surfaceElement.getBoundingClientRect();
        if (rect.width === 0)
            return;
        const cellW = rect.width / 4;
        const cellH = tile.offsetHeight + 14;
        const w = widget.w ?? 1;
        const h = widget.h ?? 1;
        const marker = document.createElement("div");
        marker.className = "drop-marker";
        marker.setAttribute("aria-hidden", "true");
        surfaceElement.append(marker);
        tile.classList.add("dragging");
        let target = { x: widget.x ?? 0, y: widget.y ?? 0 };
        let done = false;
        const move = (moveEvent) => {
            const x = Math.max(0, Math.min(4 - w, Math.round((moveEvent.clientX - rect.left) / cellW)));
            const y = Math.max(0, Math.round((moveEvent.clientY - rect.top) / cellH));
            target = { x, y };
            marker.style.gridColumn = `${x + 1} / span ${w}`;
            marker.style.gridRow = `${y + 1} / span ${h}`;
        };
        const end = () => {
            if (done)
                return;
            done = true;
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
            marker.remove();
            tile.classList.remove("dragging");
            if (target.x !== (widget.x ?? 0) || target.y !== (widget.y ?? 0)) {
                actions.placeWidget(widget.registryId, target.x, target.y);
            }
        };
        move(event.nativeEvent);
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        event.preventDefault();
    };
    const beginResize = (event, tile, widget) => {
        if (!editing || event.button !== 0)
            return;
        const surfaceElement = grid.current;
        if (surfaceElement === null || screen?.narrow === true)
            return;
        const rect = surfaceElement.getBoundingClientRect();
        if (rect.width === 0)
            return;
        const cellW = rect.width / 4;
        const cellH = tile.offsetHeight + 14;
        const x = widget.x ?? 0;
        const y = widget.y ?? 0;
        const marker = document.createElement("div");
        marker.className = "drop-marker";
        marker.setAttribute("aria-hidden", "true");
        surfaceElement.append(marker);
        tile.classList.add("dragging");
        let target = widget.size;
        let done = false;
        const move = (moveEvent) => {
            const w = Math.max(1, Math.min(4 - x, Math.round((moveEvent.clientX - rect.left) / cellW) - x));
            const h = Math.max(1, Math.min(2, Math.round((moveEvent.clientY - rect.top) / cellH) - y));
            target = w >= 4 ? "full" : w >= 2 && h >= 2 ? "2x2" : w >= 2 ? "2x1" : h >= 2 ? "1x2" : "1x1";
            marker.style.gridColumn = `${x + 1} / span ${w}`;
            marker.style.gridRow = `${y + 1} / span ${h}`;
        };
        const end = () => {
            if (done)
                return;
            done = true;
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
            marker.remove();
            tile.classList.remove("dragging");
            if (target !== widget.size) {
                actions.resizeWidget(widget.registryId, target);
            }
        };
        move(event.nativeEvent);
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        event.preventDefault();
    };
    const context = {
        editing,
        narrow: screen?.narrow === true,
        pendingRemove,
        hostLabel,
        renderHostWidget,
        actions,
        requestRemove,
        beginDrag,
        beginResize,
    };
    const placed = new Set((screen?.widgets ?? []).flatMap(entryRegistryIds));
    const choices = (screen?.choices ?? []).filter((candidate) => !placed.has(candidate.registryId) && matchesWidgetQuery(candidate, widgetQuery));
    const createScreen = () => {
        const name = newScreenName.trim();
        if (name.length === 0)
            return;
        actions.createScreen(name);
        setNewScreenName("");
    };
    return (_jsxs("section", { id: "screen", className: "screen", "aria-label": "Screen", hidden: !visible, children: [_jsxs("header", { className: "screen-head", children: [_jsxs("div", { className: "screen-title", children: [_jsx("p", { className: "eyebrow", children: screen === undefined ? "Unavailable screen" : "Screen" }), _jsx("h1", { id: "screen-name", children: screen ? screen.name : (screenTab?.title ?? "") })] }), _jsx("button", { id: "screens-toggle", className: "edit-toggle", type: "button", "aria-expanded": managingScreens, hidden: !available, onClick: () => {
                            setManagingScreens(!managingScreens);
                            setEditing(false);
                        }, children: managingScreens ? "Done" : "Screens" }), _jsx("button", { id: "edit-toggle", className: "edit-toggle", type: "button", "aria-pressed": editing, hidden: !available, onClick: () => {
                            setEditing(!editing);
                            setManagingScreens(false);
                        }, children: editing ? "Done" : "Edit" })] }), _jsx(NoticeBar, { id: "notice", message: view.notice }), _jsx(ScreensPanel, { screens: view.screenList, screenManagerNote: view.screenManagerNote, managing: managingScreens && canEdit, newName: newScreenName, setName: setNewScreenName, newNameInput: newScreenInput, actions: actions, create: createScreen }), _jsx(NoticeBar, { id: "reminder-status", message: view.reminderStatus }), _jsxs("div", { id: "edit-bar", className: "edit-bar", hidden: !editing || !canEdit, children: [_jsxs("div", { className: "edit-add", children: [_jsx("label", { htmlFor: "widget-search", children: "Add widget" }), _jsx("input", { id: "widget-search", className: "field", type: "search", placeholder: "Search widgets\u2026", autoComplete: "off", spellCheck: false, value: widgetQuery, onChange: (event) => setWidgetQuery(event.target.value), onKeyDown: (event) => {
                                    if (event.key !== "Escape")
                                        return;
                                    event.preventDefault();
                                    setWidgetQuery("");
                                } }), _jsx("select", { ref: choice, id: "widget-choice", "aria-label": "Widgets to add", children: choices.length === 0 ? (_jsx("option", { disabled: true, value: "", children: widgetQuery.trim().length === 0
                                        ? "Every available widget is already here"
                                        : `No widget matches “${widgetQuery.trim()}”` })) : (choices.map((candidate) => (_jsx("option", { value: candidate.registryId, children: `${candidate.title} — ${candidate.appName} · ${sizeLabel(candidate.size)}` }, candidate.registryId)))) }), _jsx("button", { id: "add-widget", className: "action action-primary", type: "button", disabled: choices.length === 0, onClick: () => {
                                    const registryId = choice.current?.value ?? "";
                                    if (registryId.length === 0)
                                        return;
                                    actions.addWidget(registryId);
                                }, children: "Add" })] }), _jsx("p", { className: "hint", children: "Drag a tile by its handle, or use the size picker. Delete asks once before it removes." })] }), _jsx("div", { id: "widgets", className: "widgets", "data-narrow": screen?.narrow === true ? "true" : "false", ref: grid, children: screen === undefined || !screen.available ? (_jsx("p", { className: "empty", children: `${screenTab?.title ?? "This tab"} is not a screen this build has. The tab is kept so you can close it.` })) : screen.widgets.length === 0 ? (screen.id === view.homeScreenId ? (_jsx(HomeEmpty, { packs: view.packs, actions: actions })) : (_jsx("p", { className: "empty", children: "This Screen has no widgets. Choose Edit to add one." }))) : (screen.widgets.map((entry, index) => entry.kind === "row" ? (_jsx(RowTile, { row: entry, context: context }, `row:${entry.x}:${entry.y}:${entry.items.map((item) => item.widget.registryId).join(",")}`)) : (_jsx(WidgetTile, { widget: entry, index: index, total: screen.widgets.length, context: context }, entry.registryId)))) })] }));
}
//# sourceMappingURL=ScreensSurface.js.map