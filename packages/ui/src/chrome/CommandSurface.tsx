import type { CommandOutcome } from "@suite/miniapp/contracts";
import { useEffect, useRef, useState } from "react";
import type {
  CommandAppRow,
  CommandInvokeResult,
  CommandListingView,
  CommandMode,
  CommandRow,
  CommandScopeView,
  CommandSearchHit,
  CommandSearchView,
} from "./types.js";

const EMPTY_LISTING: CommandListingView = { commands: [], apps: [], recent: [], notice: null };

/** Everything the surface draws. Only what a person typed or which row is chosen is here. */
export interface CommandSurfaceState {
  readonly mode: CommandMode;
  readonly appId: string;
  readonly scopeId: string;
  readonly query: string;
  readonly listing: CommandListingView;
  readonly itemsView: CommandScopeView | null;
  readonly searchView: CommandSearchView | null;
  readonly chosen: number;
  readonly message: string | null;
}

/**
 * What the Command Surface asks its superapp for.
 *
 * The superapp owns discovery, consent, ranking, recency and every provider call. The surface
 * draws the answer and calls back; it never reaches a miniapp and never indexes content.
 */
export interface CommandSurfaceSource {
  list(
    query: string,
    mode: CommandMode,
    miniappId: string | null,
    scope: string,
  ): Promise<CommandListingView | undefined>;
  search(query: string, scope: string): Promise<CommandSearchView | undefined>;
  items(miniappId: string, scopeId: string, limit: number): Promise<CommandScopeView | undefined>;
  /** Invoke one command. The superapp decides the arguments, including an app's own quick capture. */
  invoke(command: CommandRow, query: string): Promise<CommandInvokeResult>;
  capture(miniappId: string, scopeId: string, text: string): Promise<CommandOutcome | undefined>;
  openItem(miniappId: string, scopeId: string, itemId: string): Promise<CommandOutcome | undefined>;
  /** Open one search hit through the link its miniapp supplied. */
  openHit(hit: CommandSearchHit): Promise<unknown>;
  clearRecents(): Promise<CommandListingView | undefined>;
}

function commandApp(state: CommandSurfaceState): CommandAppRow | null {
  return (
    state.listing.apps.find((app) => (app.id ?? "") === state.appId) ??
    state.listing.apps[0] ??
    null
  );
}

function commandAppValue(app: { readonly id: string | null }): string {
  return app.id ?? "";
}

function commandScopeChoices(state: CommandSurfaceState): readonly string[] {
  const app = commandApp(state);
  if (app === null || app.scopes.length === 0) return ["global"];
  return app.scopes;
}

function commandMatchesApp(state: CommandSurfaceState, command: CommandRow): boolean {
  if (state.appId === "*") return true;
  if (state.appId === "") return command.source === "superapp";
  return command.miniappId === state.appId;
}

function visibleCommands(state: CommandSurfaceState): readonly CommandRow[] {
  return state.listing.commands.filter((command) => commandMatchesApp(state, command));
}

function visibleHits(state: CommandSurfaceState): readonly CommandSearchHit[] {
  return state.searchView?.hits ?? [];
}

function selectedCount(state: CommandSurfaceState): number {
  if (state.mode === "search") return visibleHits(state).length;
  if (state.mode === "command") return visibleCommands(state).length;
  return 0;
}

/** The row a press acts on: a shorter list clamps the highlight, as the vanilla page did. */
function chosenIndex(state: CommandSurfaceState): number {
  return Math.min(state.chosen, Math.max(0, selectedCount(state) - 1));
}

const PLACEHOLDERS: Readonly<Record<CommandMode, string>> = {
  capture: "What do you want to capture?",
  search: "Search installed apps…",
  command: "Type a command name…",
};

const HINTS: Readonly<Record<CommandMode, string>> = {
  capture: "Enter to capture · ↑↓ to choose a scope · Esc to close",
  search: "Enter to open a result · Esc to close",
  command: "↑↓ to choose · Enter to run · Esc to close",
};

const MODES: readonly { readonly mode: CommandMode; readonly label: string }[] = [
  { mode: "capture", label: "Capture" },
  { mode: "command", label: "Command" },
  { mode: "search", label: "Search" },
];

export interface CommandSurfaceViewProps {
  readonly open: boolean;
  readonly state: CommandSurfaceState;
  readonly input: { readonly current: HTMLInputElement | null };
  readonly onMode: (mode: CommandMode) => void;
  readonly onApp: (appId: string) => void;
  readonly onScope: (scopeId: string) => void;
  readonly onQuery: (query: string) => void;
  readonly onClose: () => void;
  readonly onArrow: (step: 1 | -1) => void;
  readonly onActivate: (index: number) => void;
  readonly onInvoke: () => void;
  readonly onOpenItem: (itemId: string) => void;
  readonly onClearRecents: () => void;
}

function ResultRow({
  title,
  subtitle,
  source,
  selected,
  index,
  onActivate,
}: {
  readonly title: string;
  readonly subtitle: string | null;
  readonly source: string;
  readonly selected: boolean;
  readonly index: number;
  readonly onActivate: (index: number) => void;
}) {
  return (
    <button
      type="button"
      className="command-result"
      role="option"
      aria-selected={selected}
      onClick={() => onActivate(index)}
    >
      <span>{title}</span>
      <span className="command-result-subtitle">{subtitle ?? ""}</span>
      <span className="command-result-source">{source}</span>
    </button>
  );
}

/**
 * The Command Surface as it draws.
 *
 * One input with Capture, Command and Search modes over the superapp's own listing, the
 * miniapp-declared commands and scopes, and the open miniapps' search providers. Nothing here
 * indexes content or reaches a miniapp.
 */
export function CommandSurfaceView({
  open,
  state,
  input,
  onMode,
  onApp,
  onScope,
  onQuery,
  onClose,
  onArrow,
  onActivate,
  onInvoke,
  onOpenItem,
  onClearRecents,
}: CommandSurfaceViewProps) {
  const app = commandApp(state);
  const scopes = commandScopeChoices(state);
  const commands = visibleCommands(state);
  const hits = visibleHits(state);
  const chosen = chosenIndex(state);
  const note = state.message ?? state.listing.notice;
  const scopePanel = state.mode === "capture" && state.appId !== "*" && state.appId !== "";
  // A listbox must contain options. Capture mode and a no-match query have none, so the
  // container keeps its id and classes but does not claim a listbox role it cannot satisfy.
  const listable =
    state.mode === "search" ? hits.length > 0 : state.mode === "command" && commands.length > 0;

  const ageLabel = (() => {
    const view = state.itemsView;
    if (view === null) return "Not loaded";
    if (view.ageMs === null) return view.placeholder ? "Placeholder" : "Live";
    if (view.stale) return `${Math.max(0, Math.round(view.ageMs / 1000))}s old`;
    return "Live";
  })();

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a press on the backdrop closes; Escape is bound on the document by the shell.
    <section
      id="command-surface"
      className="command-surface"
      role="dialog"
      aria-modal="true"
      aria-labelledby="command-title"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="command-box">
        <header className="command-head">
          <p className="eyebrow">One input, three modes</p>
          <h1 id="command-title">Command Surface</h1>
          <fieldset className="command-modes">
            <legend className="visually-hidden">Command Surface mode</legend>
            {MODES.map((entry) => (
              <button
                key={entry.mode}
                className="command-mode"
                type="button"
                data-mode={entry.mode}
                aria-pressed={state.mode === entry.mode}
                onClick={() => onMode(entry.mode)}
              >
                {entry.label}
              </button>
            ))}
          </fieldset>
          <button
            id="command-close"
            className="command-close"
            type="button"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className="command-apps">
          <label className="command-field">
            <span>App</span>
            <select
              id="command-app"
              value={state.appId}
              onChange={(event) => onApp(event.target.value)}
            >
              <option value="*">All apps</option>
              {state.listing.apps.map((entry) => (
                <option key={commandAppValue(entry)} value={commandAppValue(entry)}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <label className="command-field">
            <span>Scope</span>
            <select
              id="command-scope"
              value={state.scopeId}
              disabled={state.appId === "*" || state.appId === ""}
              onChange={(event) => onScope(event.target.value)}
            >
              {scopes.map((scope) => (
                <option key={scope} value={scope}>
                  {scope}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="command-input">
          <span className="visually-hidden">Command Surface input</span>
          <input
            ref={input}
            id="command-query"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder={PLACEHOLDERS[state.mode]}
            value={state.query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                onArrow(event.key === "ArrowDown" ? 1 : -1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                onInvoke();
              } else if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              }
            }}
          />
        </label>

        <p
          id="command-note"
          className="notice"
          role="status"
          aria-live="polite"
          hidden={note === null || note === undefined || note === ""}
        >
          {note ?? ""}
        </p>

        <div
          id="command-results"
          className="command-results"
          {...(listable ? { role: "listbox" as const, "aria-label": "Commands" } : {})}
        >
          {state.mode === "search" ? (
            hits.length === 0 ? (
              <p className="empty">
                No search results yet. Keep typing, or open the app to search it.
              </p>
            ) : (
              hits.map((hit, index) => (
                <ResultRow
                  key={`${hit.miniappId}:${hit.id}`}
                  title={hit.title}
                  subtitle={hit.subtitle ?? ""}
                  source={hit.miniappName}
                  selected={index === chosen}
                  index={index}
                  onActivate={onActivate}
                />
              ))
            )
          ) : state.mode === "capture" ? (
            <p className="empty">
              {state.appId === "*" || state.appId === ""
                ? "Choose an app and a scope, then type what to capture."
                : "Type what to capture, then press Enter."}
            </p>
          ) : commands.length === 0 ? (
            <p className="empty">{`No command matches “${state.query.trim()}”.`}</p>
          ) : (
            commands.map((command, index) => (
              <ResultRow
                key={command.id}
                title={command.title}
                subtitle={command.subtitle ?? ""}
                source={command.miniappName}
                selected={index === chosen}
                index={index}
                onActivate={onActivate}
              />
            ))
          )}
        </div>

        <section id="command-scope-panel" className="command-scope-panel" hidden={!scopePanel}>
          <div className="command-scope-head">
            <h2 id="command-scope-title">{`${app?.name ?? state.appId} · ${state.scopeId}`}</h2>
            <span id="command-scope-age" className="pill">
              {ageLabel}
            </span>
          </div>
          <ul id="command-items" className="command-items">
            {state.itemsView === null ? (
              <li className="empty">Choose the app's scope to load its rows.</li>
            ) : (
              <>
                {state.itemsView.message !== null && state.itemsView.message !== undefined ? (
                  <li className={state.itemsView.stale ? "card-warning" : "widget-muted"}>
                    {state.itemsView.message}
                  </li>
                ) : null}
                {(state.itemsView.items ?? []).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={item.done ? "command-item command-item-done" : "command-item"}
                      onClick={() => onOpenItem(item.id)}
                    >
                      {item.title}
                      {item.detail ? (
                        <span className="command-item-detail">{item.detail}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </>
            )}
          </ul>
        </section>

        <footer className="command-foot">
          <span id="command-hint">{HINTS[state.mode]}</span>
          <button
            id="command-clear-recents"
            className="action"
            type="button"
            disabled={state.listing.recent.length === 0}
            onClick={onClearRecents}
          >
            Clear recents
          </button>
        </footer>
      </div>
    </section>
  );
}

export interface CommandSurfaceProps {
  readonly open: boolean;
  /** The active miniapp tab, so opening starts on that app; null starts on All apps. */
  readonly activeMiniappId: string | null;
  readonly source: CommandSurfaceSource;
  readonly onClose: () => void;
}

/** The stateful half: it owns what was typed, asks the superapp and invokes. */
export function CommandSurface({ open, activeMiniappId, source, onClose }: CommandSurfaceProps) {
  const [view, setView] = useState<CommandSurfaceState>({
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
  const input = useRef<HTMLInputElement | null>(null);
  const busy = useRef(false);
  const request = useRef(0);
  const opened = useRef(false);
  const latest = useRef(view);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    latest.current = view;
  });

  const patch = (next: Partial<CommandSurfaceState>): void => {
    setView((current) => ({ ...current, ...next }));
  };

  /** The scoped command call: a refusal is the surface's note, not the page's notice. */
  const runCommandAction = async (action: () => Promise<void>): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch (error) {
      patch({
        message: error instanceof Error ? error.message : "The superapp refused that action.",
      });
    } finally {
      busy.current = false;
    }
  };

  // Opening resets the surface to Command with the active miniapp as the app, as before.
  useEffect(() => {
    if (!open) {
      opened.current = false;
      return;
    }
    if (opened.current) return;
    opened.current = true;
    setView((current) => ({
      ...current,
      mode: "command",
      message: null,
      chosen: 0,
      query: "",
      appId: activeMiniappId ?? "*",
      scopeId: "global",
    }));
    input.current?.focus();
  }, [open, activeMiniappId]);

  // One listing per open, mode, app, scope, query or explicit reload. The body reads the
  // latest view from a ref so a result does not restart the fetch; the listed values are
  // the triggers.
  // biome-ignore lint/correctness/useExhaustiveDependencies: view.* and reload are the triggers, not captures.
  useEffect(() => {
    if (!open) return;
    const id = request.current + 1;
    request.current = id;
    const snapshot = latest.current;
    void (async () => {
      try {
        const listing = await source.list(
          snapshot.query,
          snapshot.mode,
          snapshot.appId === "*" ? null : snapshot.appId,
          snapshot.scopeId,
        );
        if (request.current !== id) return;
        const next = listing ?? snapshot.listing;

        const values = next.apps.map(commandAppValue);
        const appId = values.includes(snapshot.appId) ? snapshot.appId : "*";
        const withApp: CommandSurfaceState = { ...snapshot, listing: next, appId };
        const scopes = commandScopeChoices(withApp);
        const scopeId = scopes.includes(snapshot.scopeId)
          ? snapshot.scopeId
          : (scopes[0] ?? "global");

        const searchView =
          snapshot.mode === "search"
            ? ((await source.search(snapshot.query, scopeId)) ?? null)
            : null;
        const itemsView =
          snapshot.mode === "capture" && appId !== "*" && appId !== ""
            ? ((await source.items(appId, scopeId, 20)) ?? null)
            : null;
        if (request.current !== id) return;
        setView((current) => ({
          ...current,
          listing: next,
          appId,
          scopeId,
          searchView,
          itemsView,
          chosen: 0,
        }));
      } catch (error) {
        if (request.current !== id) return;
        setView((current) => ({
          ...current,
          message: error instanceof Error ? error.message : "The superapp refused that action.",
        }));
      }
    })();
  }, [open, view.mode, view.appId, view.scopeId, view.query, reload, source]);

  const refresh = (): void => {
    setReload((count) => count + 1);
  };

  const invokeSelected = async (index?: number): Promise<void> => {
    if (view.mode === "search") {
      const hit = visibleHits(view)[index ?? chosenIndex(view)];
      if (hit === undefined) return;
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
        patch({ message: outcome?.message ?? "The superapp did not answer." });
        if (outcome?.ok) patch({ query: "" });
        refresh();
      });
      return;
    }

    const command = visibleCommands(view)[index ?? chosenIndex(view)];
    if (command === undefined) return;
    const text = view.query.trim();
    await runCommandAction(async () => {
      const result = await source.invoke(command, text);
      patch({ message: result.outcome?.message ?? "The superapp did not answer." });
      if (result.outcome?.ok && result.clearQuery) patch({ query: "" });
      refresh();
    });
  };

  const openItem = async (itemId: string): Promise<void> => {
    await runCommandAction(async () => {
      const outcome = await source.openItem(view.appId, view.scopeId, itemId);
      patch({ message: outcome?.message ?? "The superapp did not answer." });
      refresh();
    });
  };

  return (
    <CommandSurfaceView
      open={open}
      state={view}
      input={input}
      onMode={(mode) => {
        if (view.mode === mode) return;
        patch({ mode, chosen: 0, message: null });
      }}
      onApp={(appId) => {
        const withApp = { ...view, appId };
        patch({ appId, scopeId: commandScopeChoices(withApp)[0] ?? "global", chosen: 0 });
      }}
      onScope={(scopeId) => patch({ scopeId, chosen: 0 })}
      onQuery={(query) => patch({ query })}
      onClose={onClose}
      onArrow={(step) => {
        const count = selectedCount(view);
        if (count === 0) return;
        patch({ chosen: (chosenIndex(view) + step + count) % count });
      }}
      onActivate={(index) => {
        setView((current) => ({ ...current, chosen: index }));
        void invokeSelected(index);
      }}
      onInvoke={() => {
        void invokeSelected();
      }}
      onOpenItem={(itemId) => {
        void openItem(itemId);
      }}
      onClearRecents={() => {
        void runCommandAction(async () => {
          const listing = await source.clearRecents();
          if (listing) patch({ listing, chosen: 0 });
        });
      }}
    />
  );
}
