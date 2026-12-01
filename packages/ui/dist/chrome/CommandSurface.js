import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
const EMPTY_LISTING = { commands: [], apps: [], recent: [], notice: null };
function commandApp(state) {
    return (state.listing.apps.find((app) => (app.id ?? "") === state.appId) ??
        state.listing.apps[0] ??
        null);
}
function commandAppValue(app) {
    return app.id ?? "";
}
function commandScopeChoices(state) {
    const app = commandApp(state);
    if (app === null || app.scopes.length === 0)
        return ["global"];
    return app.scopes;
}
function commandMatchesApp(state, command) {
    if (state.appId === "*")
        return true;
    if (state.appId === "")
        return command.source === "host";
    return command.packId === state.appId;
}
function visibleCommands(state) {
    return state.listing.commands.filter((command) => commandMatchesApp(state, command));
}
function visibleHits(state) {
    return state.searchView?.hits ?? [];
}
function selectedCount(state) {
    if (state.mode === "search")
        return visibleHits(state).length;
    if (state.mode === "command")
        return visibleCommands(state).length;
    return 0;
}
/** The row a press acts on: a shorter list clamps the highlight, as the vanilla page did. */
function chosenIndex(state) {
    return Math.min(state.chosen, Math.max(0, selectedCount(state) - 1));
}
const PLACEHOLDERS = {
    capture: "What do you want to capture?",
    search: "Search installed apps…",
    command: "Type a command name…",
};
const HINTS = {
    capture: "Enter to capture · ↑↓ to choose a scope · Esc to close",
    search: "Enter to open a result · Esc to close",
    command: "↑↓ to choose · Enter to run · Esc to close",
};
const MODES = [
    { mode: "capture", label: "Capture" },
    { mode: "command", label: "Command" },
    { mode: "search", label: "Search" },
];
function ResultRow({ title, subtitle, source, selected, index, onActivate, }) {
    return (_jsxs("button", { type: "button", className: "command-result", role: "option", "aria-selected": selected, onClick: () => onActivate(index), children: [_jsx("span", { children: title }), _jsx("span", { className: "command-result-subtitle", children: subtitle ?? "" }), _jsx("span", { className: "command-result-source", children: source })] }));
}
/**
 * The Command Surface as it draws.
 *
 * One input with Capture, Command and Search modes over the host's own listing, the
 * pack-declared commands and scopes, and the open packs' search providers. Nothing here
 * indexes content or reaches a pack.
 */
export function CommandSurfaceView({ open, state, input, onMode, onApp, onScope, onQuery, onClose, onArrow, onActivate, onInvoke, onOpenItem, onClearRecents, }) {
    const app = commandApp(state);
    const scopes = commandScopeChoices(state);
    const commands = visibleCommands(state);
    const hits = visibleHits(state);
    const chosen = chosenIndex(state);
    const note = state.message ?? state.listing.notice;
    const scopePanel = state.mode === "capture" && state.appId !== "*" && state.appId !== "";
    // A listbox must contain options. Capture mode and a no-match query have none, so the
    // container keeps its id and classes but does not claim a listbox role it cannot satisfy.
    const listable = state.mode === "search"
        ? hits.length > 0
        : state.mode === "command" && commands.length > 0;
    const ageLabel = (() => {
        const view = state.itemsView;
        if (view === null)
            return "Not loaded";
        if (view.ageMs === null)
            return view.placeholder ? "Placeholder" : "Live";
        if (view.stale)
            return `${Math.max(0, Math.round(view.ageMs / 1000))}s old`;
        return "Live";
    })();
    return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a press on the backdrop closes; Escape is bound on the document by the shell.
    _jsx("section", { id: "command-surface", className: "command-surface", role: "dialog", "aria-modal": "true", "aria-labelledby": "command-title", hidden: !open, onClick: (event) => {
            if (event.target === event.currentTarget)
                onClose();
        }, children: _jsxs("div", { className: "command-box", children: [_jsxs("header", { className: "command-head", children: [_jsx("p", { className: "eyebrow", children: "One input, three modes" }), _jsx("h1", { id: "command-title", children: "Command Surface" }), _jsxs("fieldset", { className: "command-modes", children: [_jsx("legend", { className: "visually-hidden", children: "Command Surface mode" }), MODES.map((entry) => (_jsx("button", { className: "command-mode", type: "button", "data-mode": entry.mode, "aria-pressed": state.mode === entry.mode, onClick: () => onMode(entry.mode), children: entry.label }, entry.mode)))] }), _jsx("button", { id: "command-close", className: "command-close", type: "button", "aria-label": "Close", onClick: onClose, children: "\u00D7" })] }), _jsxs("div", { className: "command-apps", children: [_jsxs("label", { className: "command-field", children: [_jsx("span", { children: "App" }), _jsxs("select", { id: "command-app", value: state.appId, onChange: (event) => onApp(event.target.value), children: [_jsx("option", { value: "*", children: "All apps" }), state.listing.apps.map((entry) => (_jsx("option", { value: commandAppValue(entry), children: entry.name }, commandAppValue(entry))))] })] }), _jsxs("label", { className: "command-field", children: [_jsx("span", { children: "Scope" }), _jsx("select", { id: "command-scope", value: state.scopeId, disabled: state.appId === "*" || state.appId === "", onChange: (event) => onScope(event.target.value), children: scopes.map((scope) => (_jsx("option", { value: scope, children: scope }, scope))) })] })] }), _jsxs("label", { className: "command-input", children: [_jsx("span", { className: "visually-hidden", children: "Command Surface input" }), _jsx("input", { ref: input, id: "command-query", type: "text", autoComplete: "off", spellCheck: false, placeholder: PLACEHOLDERS[state.mode], value: state.query, onChange: (event) => onQuery(event.target.value), onKeyDown: (event) => {
                                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                    event.preventDefault();
                                    onArrow(event.key === "ArrowDown" ? 1 : -1);
                                }
                                else if (event.key === "Enter") {
                                    event.preventDefault();
                                    onInvoke();
                                }
                                else if (event.key === "Escape") {
                                    event.preventDefault();
                                    onClose();
                                }
                            } })] }), _jsx("p", { id: "command-note", className: "notice", role: "status", "aria-live": "polite", hidden: note === null || note === undefined || note === "", children: note ?? "" }), _jsx("div", { id: "command-results", className: "command-results", ...(listable ? { role: "listbox", "aria-label": "Commands" } : {}), children: state.mode === "search" ? (hits.length === 0 ? (_jsx("p", { className: "empty", children: "No search results yet. Keep typing, or open the app to search it." })) : (hits.map((hit, index) => (_jsx(ResultRow, { title: hit.title, subtitle: hit.subtitle ?? "", source: hit.packName, selected: index === chosen, index: index, onActivate: onActivate }, `${hit.packId}:${hit.id}`))))) : state.mode === "capture" ? (_jsx("p", { className: "empty", children: state.appId === "*" || state.appId === ""
                            ? "Choose an app and a scope, then type what to capture."
                            : "Type what to capture, then press Enter." })) : commands.length === 0 ? (_jsx("p", { className: "empty", children: `No command matches “${state.query.trim()}”.` })) : (commands.map((command, index) => (_jsx(ResultRow, { title: command.title, subtitle: command.subtitle ?? "", source: command.packName, selected: index === chosen, index: index, onActivate: onActivate }, command.id)))) }), _jsxs("section", { id: "command-scope-panel", className: "command-scope-panel", hidden: !scopePanel, children: [_jsxs("div", { className: "command-scope-head", children: [_jsx("h2", { id: "command-scope-title", children: `${app?.name ?? state.appId} · ${state.scopeId}` }), _jsx("span", { id: "command-scope-age", className: "pill", children: ageLabel })] }), _jsx("ul", { id: "command-items", className: "command-items", children: state.itemsView === null ? (_jsx("li", { className: "empty", children: "Choose the app's scope to load its rows." })) : (_jsxs(_Fragment, { children: [state.itemsView.message !== null && state.itemsView.message !== undefined ? (_jsx("li", { className: state.itemsView.stale ? "card-warning" : "widget-muted", children: state.itemsView.message })) : null, (state.itemsView.items ?? []).map((item) => (_jsx("li", { children: _jsxs("button", { type: "button", className: item.done ? "command-item command-item-done" : "command-item", onClick: () => onOpenItem(item.id), children: [item.title, item.detail ? (_jsx("span", { className: "command-item-detail", children: item.detail })) : null] }) }, item.id)))] })) })] }), _jsxs("footer", { className: "command-foot", children: [_jsx("span", { id: "command-hint", children: HINTS[state.mode] }), _jsx("button", { id: "command-clear-recents", className: "action", type: "button", disabled: state.listing.recent.length === 0, onClick: onClearRecents, children: "Clear recents" })] })] }) }));
}
/** The stateful half: it owns what was typed, asks the host and invokes. */
export function CommandSurface({ open, activePackId, source, onClose }) {
    const [view, setView] = useState({
        mode: "command",
        appId: "*",
        scopeId: "global",
        query: "",
        listing: EMPTY_LISTING,
        itemsView: null,
        searchView: null,
        chosen: 0,
        message: null,
    });
    const input = useRef(null);
    const busy = useRef(false);
    const request = useRef(0);
    const opened = useRef(false);
    const latest = useRef(view);
    const [reload, setReload] = useState(0);
    useEffect(() => {
        latest.current = view;
    });
    const patch = (next) => {
        setView((current) => ({ ...current, ...next }));
    };
    /** The scoped command call: a refusal is the surface's note, not the page's notice. */
    const runCommandAction = async (action) => {
        if (busy.current)
            return;
        busy.current = true;
        try {
            await action();
        }
        catch (error) {
            patch({
                message: error instanceof Error ? error.message : "The host refused that action.",
            });
        }
        finally {
            busy.current = false;
        }
    };
    // Opening resets the surface to Command with the active pack as the app, as before.
    useEffect(() => {
        if (!open) {
            opened.current = false;
            return;
        }
        if (opened.current)
            return;
        opened.current = true;
        setView((current) => ({
            ...current,
            mode: "command",
            message: null,
            chosen: 0,
            query: "",
            appId: activePackId ?? "*",
            scopeId: "global",
        }));
        input.current?.focus();
    }, [open, activePackId]);
    // One listing per open, mode, app, scope, query or explicit reload. The body reads the
    // latest view from a ref so a result does not restart the fetch; the listed values are
    // the triggers.
    // biome-ignore lint/correctness/useExhaustiveDependencies: view.* and reload are the triggers, not captures.
    useEffect(() => {
        if (!open)
            return;
        const id = request.current + 1;
        request.current = id;
        const snapshot = latest.current;
        void (async () => {
            try {
                const listing = await source.list(snapshot.query, snapshot.mode, snapshot.appId === "*" ? null : snapshot.appId, snapshot.scopeId);
                if (request.current !== id)
                    return;
                const next = listing ?? snapshot.listing;
                const values = next.apps.map(commandAppValue);
                const appId = values.includes(snapshot.appId) ? snapshot.appId : "*";
                const withApp = { ...snapshot, listing: next, appId };
                const scopes = commandScopeChoices(withApp);
                const scopeId = scopes.includes(snapshot.scopeId)
                    ? snapshot.scopeId
                    : (scopes[0] ?? "global");
                const searchView = snapshot.mode === "search"
                    ? ((await source.search(snapshot.query, scopeId)) ?? null)
                    : null;
                const itemsView = snapshot.mode === "capture" && appId !== "*" && appId !== ""
                    ? ((await source.items(appId, scopeId, 20)) ?? null)
                    : null;
                if (request.current !== id)
                    return;
                setView((current) => ({
                    ...current,
                    listing: next,
                    appId,
                    scopeId,
                    searchView,
                    itemsView,
                    chosen: 0,
                }));
            }
            catch (error) {
                if (request.current !== id)
                    return;
                setView((current) => ({
                    ...current,
                    message: error instanceof Error ? error.message : "The host refused that action.",
                }));
            }
        })();
    }, [open, view.mode, view.appId, view.scopeId, view.query, reload, source]);
    const refresh = () => {
        setReload((count) => count + 1);
    };
    const invokeSelected = async (index) => {
        if (view.mode === "search") {
            const hit = visibleHits(view)[index ?? chosenIndex(view)];
            if (hit === undefined)
                return;
            await runCommandAction(async () => {
                await source.openHit(hit);
                patch({ message: `Opened ${hit.title}.` });
            });
            return;
        }
        if (view.mode === "capture") {
            if (view.appId === "*" || view.appId === "") {
                patch({ message: "Choose an app and a scope first." });
                return;
            }
            const text = view.query.trim();
            if (text.length === 0) {
                patch({ message: "Type what to capture first." });
                return;
            }
            await runCommandAction(async () => {
                const outcome = await source.capture(view.appId, view.scopeId, text);
                patch({ message: outcome?.message ?? "The host did not answer." });
                if (outcome?.ok)
                    patch({ query: "" });
                refresh();
            });
            return;
        }
        const command = visibleCommands(view)[index ?? chosenIndex(view)];
        if (command === undefined)
            return;
        const text = view.query.trim();
        await runCommandAction(async () => {
            const result = await source.invoke(command, text);
            patch({ message: result.outcome?.message ?? "The host did not answer." });
            if (result.outcome?.ok && result.clearQuery)
                patch({ query: "" });
            refresh();
        });
    };
    const openItem = async (itemId) => {
        await runCommandAction(async () => {
            const outcome = await source.openItem(view.appId, view.scopeId, itemId);
            patch({ message: outcome?.message ?? "The host did not answer." });
            refresh();
        });
    };
    return (_jsx(CommandSurfaceView, { open: open, state: view, input: input, onMode: (mode) => {
            if (view.mode === mode)
                return;
            patch({ mode, chosen: 0, message: null });
        }, onApp: (appId) => {
            const withApp = { ...view, appId };
            patch({ appId, scopeId: commandScopeChoices(withApp)[0] ?? "global", chosen: 0 });
        }, onScope: (scopeId) => patch({ scopeId, chosen: 0 }), onQuery: (query) => patch({ query }), onClose: onClose, onArrow: (step) => {
            const count = selectedCount(view);
            if (count === 0)
                return;
            patch({ chosen: (chosenIndex(view) + step + count) % count });
        }, onActivate: (index) => {
            setView((current) => ({ ...current, chosen: index }));
            void invokeSelected(index);
        }, onInvoke: () => {
            void invokeSelected();
        }, onOpenItem: (itemId) => {
            void openItem(itemId);
        }, onClearRecents: () => {
            void runCommandAction(async () => {
                const listing = await source.clearRecents();
                if (listing)
                    patch({ listing, chosen: 0 });
            });
        } }));
}
//# sourceMappingURL=CommandSurface.js.map