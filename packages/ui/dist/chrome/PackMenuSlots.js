import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "../cx.js";
import { menuKeyDown } from "../menu/menuKeys.js";
import { FOCUS_RING, MOTION } from "../tokens.js";
const ROW = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[length:var(--text-label,12px)] outline-none";
const CONTROL = "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[length:var(--text-label,12px)]";
const MENU_BOX = "fixed z-50 overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xl)] starting:scale-95 starting:opacity-0 motion-safe:transition-[opacity,transform] motion-safe:duration-[var(--duration-fast,100ms)] motion-safe:ease-[var(--ease-standard,cubic-bezier(0.4,0,0.2,1))]";
const TONE = {
    quiet: "text-[var(--ink-faint)]",
    ok: "text-[var(--ink-muted)]",
    warn: "text-[var(--warning)]",
    danger: "text-[var(--danger)]",
};
/** A small dropdown, opened from one control in the takeover row. */
function SlotMenu({ id, label, items, glyph, help, onChoose, }) {
    const [open, setOpen] = useState(false);
    const root = useRef(null);
    const menu = useRef(null);
    // The panel is positioned from the trigger's box, not `absolute` inside it: the bar is
    // an `overflow-x-auto` container, which would clip a dropdown to the bar's own height.
    const [at, setAt] = useState(null);
    const checked = items.find((item) => item.checked === true);
    const place = useCallback(() => {
        const trigger = root.current?.getBoundingClientRect();
        if (trigger === undefined)
            return;
        setAt({
            left: Math.max(8, Math.min(trigger.left, window.innerWidth - 240)),
            top: trigger.bottom + 4,
            minWidth: Math.max(176, trigger.width),
        });
    }, []);
    function close(returnFocus) {
        setOpen(false);
        setAt(null);
        if (returnFocus)
            root.current?.querySelector("button")?.focus();
    }
    useEffect(() => {
        if (!open)
            return;
        // Focus the current choice, or the first row, the way a menu is expected to open.
        // A single compound selector would return the first row in *document order*, not the
        // checked one, so the checked query has to stand alone and fall back to a plain row.
        const panel = menu.current;
        const target = panel?.querySelector("[aria-checked='true']:not([disabled])") ??
            panel?.querySelector("[role='menuitemradio']:not([disabled]), [role='menuitem']:not([disabled])");
        target?.focus();
        const onPointerDown = (event) => {
            const inside = root.current?.contains(event.target) === true ||
                menu.current?.contains(event.target) === true;
            if (!inside)
                close(false);
        };
        const onReposition = () => place();
        window.addEventListener("pointerdown", onPointerDown, true);
        window.addEventListener("resize", onReposition);
        window.addEventListener("scroll", onReposition, true);
        return () => {
            window.removeEventListener("pointerdown", onPointerDown, true);
            window.removeEventListener("resize", onReposition);
            window.removeEventListener("scroll", onReposition, true);
        };
    }, [open, place]);
    return (_jsxs("div", { className: "relative shrink-0", ref: root, children: [_jsxs("button", { type: "button", "aria-haspopup": "menu", "aria-expanded": open, "aria-label": label, title: help?.body ?? help?.title ?? label, "data-slot-id": id, onClick: () => {
                    if (!open)
                        place();
                    setOpen(!open);
                }, className: cx(CONTROL, "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-sunk)]", MOTION, FOCUS_RING), children: [glyph === undefined ? null : (_jsx("span", { "aria-hidden": "true", className: "shrink-0", children: glyph })), _jsx("span", { className: "min-w-0 max-w-40 truncate", children: checked?.label ?? label }), _jsx("span", { "aria-hidden": "true", className: "shrink-0 text-[var(--ink-faint)]", children: "\u25be" })] }), open && at !== null
                ? createPortal(_jsx("div", { ref: menu, role: "menu", "aria-label": label, className: MENU_BOX, style: { left: at.left, top: at.top, minWidth: at.minWidth }, onKeyDown: (event) => {
                        if (event.key === "Escape") {
                            event.preventDefault();
                            close(true);
                            return;
                        }
                        // Arrow/Home/End/typeahead behaviour is the one shared helper, so a
                        // menu in the bar behaves like a menu anywhere else in the suite.
                        menuKeyDown(event);
                    }, children: items.map((item) => (_jsxs(Fragment, { children: [item.separatorBefore === true && item.checked !== true ? (_jsx("div", { role: "separator", className: "my-1 h-px bg-[var(--hairline)]" })) : null, _jsxs("button", { type: "button", 
                                // A row that reports a choice is a radio, not a plain item: that is
                                // what `menuKeys.ts` selects for and what `checked` means.
                                role: item.checked === undefined ? "menuitem" : "menuitemradio", "aria-checked": item.checked, disabled: item.disabled === true, title: item.disabledReason ??
                                    item.help?.body ??
                                    item.help?.title ??
                                    item.label, "data-slot-item": item.id, onClick: () => {
                                    close(true);
                                    onChoose({ id, item: item.id });
                                }, className: cx(ROW, "hover:bg-[var(--surface-sunk)] disabled:opacity-40", item.checked === true
                                    ? "text-[var(--ink)]"
                                    : "text-[var(--ink-muted)]", MOTION, FOCUS_RING), children: [_jsx("span", { "aria-hidden": "true", className: "w-3 shrink-0 text-[var(--accent)]", children: item.checked === true ? "\u2713" : "" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate", children: item.label }), item.description === undefined ? null : (_jsx("span", { className: "block truncate text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]", children: item.description }))] }), item.shortcut === undefined ? null : (_jsx("kbd", { className: "shrink-0 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]", children: item.shortcut }))] })] }, item.id))) }), document.body)
                : null] }));
}
/** A row of tabs, one of which is the surface being shown. */
function SlotTabs({ id, label, items, help, onChoose, }) {
    const buttons = useRef(new Map());
    const activeIndex = items.findIndex((item) => item.active);
    /**
     * One tab stop, arrows move and activate — the tab pattern this markup claims.
     *
     * Without it every tab was its own stop and the arrows were taken by whatever
     * container was above, so a pack's tab row could not be walked at all.
     */
    function moveTo(index) {
        if (items.length === 0)
            return;
        const next = items[(index + items.length) % items.length];
        if (next === undefined)
            return;
        buttons.current.get(next.id)?.focus();
        onChoose({ id, item: next.id });
    }
    return (_jsx("div", { role: "tablist", "aria-label": label, title: help?.body ?? help?.title ?? label, className: "flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", children: items.map((item, index) => (_jsx("button", { ref: (node) => {
                if (node === null)
                    buttons.current.delete(item.id);
                else
                    buttons.current.set(item.id, node);
            }, type: "button", role: "tab", "aria-selected": item.active, tabIndex: item.active || (activeIndex < 0 && index === 0) ? 0 : -1, "data-slot-id": id, "data-slot-item": item.id, onClick: () => onChoose({ id, item: item.id }), onKeyDown: (event) => {
                const keys = {
                    ArrowRight: index + 1,
                    ArrowLeft: index - 1,
                    Home: 0,
                    End: items.length - 1,
                };
                const target = keys[event.key];
                if (target === undefined)
                    return;
                event.preventDefault();
                event.stopPropagation();
                moveTo(target);
            }, className: cx(CONTROL, "max-w-[180px]", item.active
                ? "bg-[var(--surface)] text-[var(--ink)] shadow-[inset_0_-2px_0_var(--accent)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]", MOTION, FOCUS_RING), children: _jsx("span", { className: "min-w-0 truncate", children: item.label }) }, item.id))) }));
}
/** A mode control: on or off, with a glyph and a label that says which. */
function SlotToggle({ id, label, pressed, glyph, value, tone, disabled, disabledReason, title, help, onChoose, }) {
    const valueTone = disabled === true
        ? "text-[var(--ink-faint)]"
        : pressed
            ? "text-[var(--on-accent)]"
            : TONE[tone ?? "quiet"];
    return (_jsxs("button", { type: "button", "aria-pressed": pressed, "aria-disabled": disabled === true ? true : undefined, disabled: disabled === true, 
        // The pack's own sentence, when it wrote one, is the better description: it is the
        // text an explainer would say, so showing it on hover makes the two agree. A refusal
        // wins, because it explains a control that cannot be used at all.
        title: disabledReason ?? title ?? help?.body ?? help?.title ?? label, "data-slot-id": id, "data-slot-pressed": pressed ? "true" : "false", "data-slot-value": value, onClick: () => onChoose({ id }), className: cx(CONTROL, pressed
            ? "bg-[var(--accent)] text-[var(--on-accent)]"
            : "text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)]", disabled === true ? "opacity-40" : undefined, MOTION, FOCUS_RING), children: [glyph === undefined ? null : (_jsx("span", { "aria-hidden": "true", className: "shrink-0", children: glyph })), _jsx("span", { className: "min-w-0 truncate", children: label }), value === undefined ? null : (_jsx("span", { className: cx("shrink-0 text-[length:var(--text-caption,11px)] tabular-nums", valueTone), children: value }))] }));
}
/**
 * A small closed set, drawn as one segmented control.
 *
 * It is a `radiogroup`, not a row of pressed buttons: exactly one option is chosen, and
 * arrows move through it with the same roving tab stop the tab list uses.
 */
function SlotSegmented({ id, label, value, options, help, onChoose, }) {
    const buttons = useRef(new Map());
    const activeIndex = options.findIndex((option) => option.id === value);
    function moveTo(index) {
        if (options.length === 0)
            return;
        const next = options[(index + options.length) % options.length];
        if (next === undefined)
            return;
        buttons.current.get(next.id)?.focus();
        onChoose({ id, item: next.id });
    }
    return (_jsx("div", { role: "radiogroup", "aria-label": label, title: help?.body ?? help?.title ?? label, className: "flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--hairline)] bg-[var(--surface-sunk)] p-0.5", children: options.map((option, index) => {
            const selected = option.id === value;
            return (_jsx("button", { ref: (node) => {
                    if (node === null)
                        buttons.current.delete(option.id);
                    else
                        buttons.current.set(option.id, node);
                }, type: "button", role: "radio", "aria-checked": selected, tabIndex: selected || (activeIndex < 0 && index === 0) ? 0 : -1, "data-slot-id": id, "data-slot-item": option.id, onClick: () => onChoose({ id, item: option.id }), onKeyDown: (event) => {
                    const keys = {
                        ArrowRight: index + 1,
                        ArrowLeft: index - 1,
                        Home: 0,
                        End: options.length - 1,
                    };
                    const target = keys[event.key];
                    if (target === undefined)
                        return;
                    event.preventDefault();
                    event.stopPropagation();
                    moveTo(target);
                }, className: cx("flex h-6 shrink-0 items-center rounded-[var(--radius-sm)] px-2 text-[length:var(--text-caption,11px)]", selected
                    ? "bg-[var(--surface)] text-[var(--ink)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]", MOTION, FOCUS_RING), children: option.label }, option.id));
        }) }));
}
/** A group of icon buttons: undo/redo, history, outline. */
function SlotButtons({ buttons, help, onChoose, }) {
    return (_jsx("span", { className: "flex shrink-0 items-center gap-0.5", title: help === undefined ? undefined : (help.body ?? help.title), children: buttons.map((button) => (_jsx("button", { type: "button", "aria-label": button.label, "aria-pressed": button.pressed === undefined ? undefined : button.pressed, title: button.title ?? button.label, disabled: button.disabled === true, "data-slot-id": button.id, onClick: () => onChoose({ id: button.id }), className: cx(CONTROL, "px-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-sunk)] hover:text-[var(--ink)] disabled:opacity-40", button.pressed === true
                ? "bg-[var(--surface-sunk)] text-[var(--ink)]"
                : undefined, MOTION, FOCUS_RING), children: button.glyph === undefined ? (_jsx("span", { className: "min-w-0 truncate", children: button.label })) : (_jsx("span", { "aria-hidden": "true", children: button.glyph })) }, button.id))) }));
}
/** Build the inline node and the fold rows for one published control. */
function renderControl(control, onChoose) {
    switch (control.kind) {
        case "menu": {
            const node = (_jsx(SlotMenu, { id: control.id, label: control.label, items: control.items, help: control.help, onChoose: onChoose }));
            const rows = control.items.map((item) => ({
                key: `${control.id}.${item.id}`,
                label: item.label,
                ...(item.description === undefined
                    ? {}
                    : { description: item.description }),
                role: item.checked === undefined ? "command" : "choice",
                ...(item.checked === undefined ? {} : { checked: item.checked }),
                ...(item.disabled === true ? { disabled: true } : {}),
                ...(item.disabledReason === undefined
                    ? {}
                    : { disabledReason: item.disabledReason }),
                group: control.label,
                choose: () => onChoose({ id: control.id, item: item.id }),
                action: { id: control.id, item: item.id },
            }));
            return { key: control.id, group: control.label, node, rows };
        }
        case "tabs": {
            const node = (_jsx(SlotTabs, { id: control.id, label: control.label, items: control.items, help: control.help, onChoose: onChoose }));
            const rows = control.items.map((item) => ({
                key: `${control.id}.${item.id}`,
                label: item.label,
                role: "choice",
                checked: item.active,
                group: control.label,
                choose: () => onChoose({ id: control.id, item: item.id }),
                action: { id: control.id, item: item.id },
            }));
            return { key: control.id, group: control.label, node, rows };
        }
        case "toggle": {
            const node = (_jsx(SlotToggle, { id: control.id, label: control.label, pressed: control.pressed, glyph: control.glyph, value: control.value, tone: control.tone, disabled: control.disabled, disabledReason: control.disabledReason, title: control.title, help: control.help, onChoose: onChoose }));
            const rows = [
                {
                    key: control.id,
                    label: control.value === undefined
                        ? control.label
                        : `${control.label} (${control.value})`,
                    ...(control.glyph === undefined ? {} : { glyph: control.glyph }),
                    ...(control.disabledReason === undefined
                        ? {}
                        : { disabledReason: control.disabledReason }),
                    role: "toggle",
                    checked: control.pressed,
                    ...(control.disabled === true ? { disabled: true } : {}),
                    ...(control.help?.title === undefined
                        ? {}
                        : { group: control.help.title }),
                    choose: () => onChoose({ id: control.id }),
                    action: { id: control.id },
                },
            ];
            return {
                key: control.id,
                ...(control.help?.title === undefined ? {} : { group: control.help.title }),
                node,
                rows,
            };
        }
        case "buttons": {
            const node = (_jsx(SlotButtons, { buttons: control.items, help: control.help, onChoose: onChoose }));
            const rows = control.items.map((item) => ({
                key: item.id,
                label: item.label,
                ...(item.glyph === undefined ? {} : { glyph: item.glyph }),
                role: item.pressed === undefined ? "command" : "toggle",
                ...(item.pressed === undefined ? {} : { checked: item.pressed }),
                ...(item.disabled === true ? { disabled: true } : {}),
                ...(item.title === undefined ? {} : { description: item.title }),
                ...(control.help?.title === undefined
                    ? {}
                    : { group: control.help.title }),
                choose: () => onChoose({ id: item.id }),
                action: { id: item.id },
            }));
            return {
                key: control.id,
                ...(control.help?.title === undefined ? {} : { group: control.help.title }),
                node,
                rows,
            };
        }
        case "segmented": {
            const node = (_jsx(SlotSegmented, { id: control.id, label: control.label, value: control.value, options: control.options, help: control.help, onChoose: onChoose }));
            const rows = control.options.map((option) => ({
                key: `${control.id}.${option.id}`,
                label: option.label,
                role: "choice",
                checked: option.id === control.value,
                group: control.label,
                choose: () => onChoose({ id: control.id, item: option.id }),
                action: { id: control.id, item: option.id },
            }));
            return { key: control.id, group: control.label, node, rows };
        }
    }
}
/**
 * Turn the pack's publication into the zones the bar has room for.
 *
 * Returned as nodes rather than rendered in place, so `HostTabBar` keeps ownership of the
 * bar's layout: the host decides where a zone sits, and a pack only decides what is in it.
 * `controls` is the same material as a model, which is what lets the host fold a row that
 * does not fit without reaching into a pack's React tree.
 */
export function packMenuZones(slots, onChoose) {
    if (slots === null)
        return { navigation: null, controls: [] };
    const context = slots.title === null ? null : (_jsx("div", { className: "hidden min-w-0 shrink-0 items-center lg:flex", children: _jsx("span", { className: "max-w-56 truncate text-[length:var(--text-body,13px)] font-medium text-[var(--ink)]", title: slots.title, children: slots.title }) }));
    const controls = slots.navigation.map((control) => renderControl(control, onChoose));
    const navigation = controls.length === 0 ? null : (_jsx("div", { className: "flex min-w-0 flex-initial items-center gap-1", children: controls.map((control) => (_jsx(Fragment, { children: control.node }, control.key))) }));
    const status = slots.status === undefined ? null : (_jsx("span", { role: slots.status.tone === "danger" ? "alert" : undefined, title: slots.status.title ?? slots.status.help?.body ?? slots.status.label, "data-slot-id": slots.status.id, className: cx("shrink-0 text-[length:var(--text-caption,11px)]", TONE[slots.status.tone]), children: slots.status.label }));
    const actions = slots.actions.length === 0 && status === null ? null : (_jsxs("div", { className: "flex shrink-0 items-center gap-1", children: [status, slots.actions.map((button) => (_jsxs("button", { type: "button", "aria-label": button.label, "aria-pressed": button.pressed === undefined ? undefined : button.pressed, title: button.title ?? button.help?.body ?? button.label, disabled: button.disabled === true, "data-slot-id": button.id, onClick: () => onChoose({ id: button.id }), className: cx(CONTROL, "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-sunk)] disabled:opacity-40", MOTION, FOCUS_RING), children: [button.glyph === undefined ? null : (_jsx("span", { "aria-hidden": "true", className: "shrink-0", children: button.glyph })), _jsx("span", { className: "min-w-0 truncate", children: button.label })] }, button.id)))] }));
    return {
        ...(context === null ? {} : { context }),
        navigation,
        controls,
        ...(actions === null ? {} : { actions }),
    };
}
//# sourceMappingURL=PackMenuSlots.js.map