import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type CommandSurfaceState, CommandSurfaceView } from "./CommandSurface.js";
import type { CommandListingView, CommandScopeView } from "./types.js";

const listing = (overrides: Partial<CommandListingView> = {}): CommandListingView => ({
  commands: [
    {
      id: "desk.settings",
      title: "Open Settings",
      subtitle: "Suite Desk",
      scope: "global",
      source: "superapp",
      miniappId: null,
      miniappName: "Suite Desk",
    },
    {
      id: "planner.quick-task",
      title: "Quick task",
      subtitle: "Planner",
      scope: "today",
      source: "miniapp",
      miniappId: "planner",
      miniappName: "Planner",
    },
  ],
  apps: [
    { id: null, name: "Suite Desk", scopes: [] },
    { id: "planner", name: "Planner", scopes: ["today", "inbox"] },
  ],
  recent: [],
  notice: null,
  ...overrides,
});

const view = (overrides: Partial<CommandSurfaceState> = {}): CommandSurfaceState => ({
  mode: "command",
  appId: "*",
  scopeId: "global",
  query: "",
  listing: listing(),
  itemsView: null,
  searchView: null,
  chosen: 0,
  message: null,
  ...overrides,
});

function markup(state: CommandSurfaceState, open = true): string {
  return renderToStaticMarkup(
    createElement(CommandSurfaceView, {
      open,
      state,
      input: { current: null },
      onMode: vi.fn(),
      onApp: vi.fn(),
      onScope: vi.fn(),
      onQuery: vi.fn(),
      onClose: vi.fn(),
      onArrow: vi.fn(),
      onActivate: vi.fn(),
      onInvoke: vi.fn(),
      onOpenItem: vi.fn(),
      onClearRecents: vi.fn(),
    }),
  );
}

const scopeView = (overrides: Partial<CommandScopeView> = {}): CommandScopeView => ({
  ok: true,
  scopes: [],
  items: [],
  ageMs: null,
  stale: false,
  placeholder: false,
  message: null,
  ...overrides,
});

describe("the Command Surface", () => {
  it("keeps the dialog, its three modes and the one input", () => {
    const html = markup(view());
    for (const fragment of [
      'id="command-surface"',
      'class="command-surface"',
      'role="dialog"',
      'aria-modal="true"',
      'aria-labelledby="command-title"',
      'id="command-title"',
      "Command Surface",
      "One input, three modes",
      'class="command-modes"',
      'data-mode="capture"',
      'data-mode="command"',
      'data-mode="search"',
      'id="command-close"',
      'aria-label="Close"',
      'id="command-app"',
      "All apps",
      "Planner",
      'id="command-scope"',
      'id="command-query"',
      'id="command-results"',
      'role="listbox"',
      'aria-label="Commands"',
      'id="command-scope-panel"',
      'id="command-hint"',
      'id="command-clear-recents"',
      "Clear recents",
    ]) {
      expect(html).toContain(fragment);
    }
    expect(html).toContain('aria-pressed="true"');
  });

  it("presses the current mode and disables the scope until an app is chosen", () => {
    const command = markup(view());
    expect(command).toMatch(/data-mode="command"[^>]*aria-pressed="true"/u);
    expect(command).toMatch(/id="command-scope"[^>]*disabled/u);

    const capture = markup(view({ mode: "capture", appId: "planner", scopeId: "today" }));
    expect(capture).toMatch(/data-mode="capture"[^>]*aria-pressed="true"/u);
    expect(capture).not.toMatch(/id="command-scope"[^>]*disabled/u);
  });

  it("draws every matching command with its subtitle and source", () => {
    const html = markup(view({ chosen: 1 }));
    expect(html).toContain('role="option"');
    expect(html).toContain("Quick task");
    expect(html).toContain("Open Settings");
    expect(html).toContain('class="command-result-subtitle"');
    expect(html).toContain('class="command-result-source"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
  });

  it("filters the commands to the chosen app", () => {
    const html = markup(view({ appId: "planner" }));
    expect(html).toContain("Quick task");
    expect(html).not.toContain("Open Settings");
  });

  it("says which query matched nothing", () => {
    const html = markup(view({ query: "zzz", listing: listing({ commands: [] }) }));
    expect(html).toContain("No command matches “zzz”.");
    expect(html).toContain('placeholder="Type a command name…"');
    expect(html).toContain("↑↓ to choose · Enter to run · Esc to close");
  });

  it("asks for an app and a scope before a capture", () => {
    const all = markup(view({ mode: "capture" }));
    expect(all).toContain("Choose an app and a scope, then type what to capture.");
    expect(all).toContain('placeholder="What do you want to capture?"');
    expect(all).toContain("Enter to capture · ↑↓ to choose a scope · Esc to close");
    expect(all).toMatch(/id="command-scope-panel"[^>]*hidden/u);

    const chosen = markup(
      view({
        mode: "capture",
        appId: "planner",
        scopeId: "today",
        itemsView: scopeView({
          items: [
            { id: "task-1", title: "Write the port", detail: "Today", done: false },
            { id: "task-2", title: "Ship it", done: true },
          ],
          message: "Two rows.",
        }),
      }),
    );
    expect(chosen).not.toMatch(/id="command-scope-panel"[^>]*hidden/u);
    expect(chosen).toContain("Planner · today");
    expect(chosen).toContain("Live");
    expect(chosen).toContain("Type what to capture, then press Enter.");
    expect(chosen).toContain("Two rows.");
    expect(chosen).toContain('class="command-item"');
    expect(chosen).toContain('class="command-item command-item-done"');
    expect(chosen).toContain('class="command-item-detail"');
  });

  it("names a stale scope's age and its warning", () => {
    const html = markup(
      view({
        mode: "capture",
        appId: "planner",
        scopeId: "today",
        itemsView: scopeView({
          ageMs: 4200,
          stale: true,
          message: "Open app to refresh",
        }),
      }),
    );
    expect(html).toContain("4s old");
    expect(html).toContain('class="card-warning"');
    expect(html).toContain("Open app to refresh");
  });

  it("says a scope is not loaded until the app answers", () => {
    const html = markup(view({ mode: "capture", appId: "planner", scopeId: "today" }));
    expect(html).toContain("Not loaded");
    expect(html).toContain("Choose the app&#x27;s scope to load its rows.");
  });

  it("draws search hits and their empty state", () => {
    const hits = markup(
      view({
        mode: "search",
        searchView: {
          ok: true,
          hits: [
            {
              miniappId: "planner",
              miniappName: "Planner",
              id: "task-1",
              title: "Write the port",
              subtitle: "Today",
              open: "suite://planner/task-1",
            },
          ],
          message: null,
        },
      }),
    );
    expect(hits).toContain("Write the port");
    expect(hits).toContain("Planner");
    expect(hits).toContain('placeholder="Search installed apps…"');
    expect(hits).toContain("Enter to open a result · Esc to close");

    expect(markup(view({ mode: "search" }))).toContain(
      "No search results yet. Keep typing, or open the app to search it.",
    );
  });

  it("shows the surface's message, then the superapp's notice, and hides the note when quiet", () => {
    expect(markup(view({ message: "The superapp refused that action." }))).toContain(
      "The superapp refused that action.",
    );
    expect(
      markup(view({ listing: listing({ notice: "Planner needs the commands grant." }) })),
    ).toContain("Planner needs the commands grant.");
    expect(markup(view())).toMatch(/id="command-note"[^>]*hidden/u);
  });

  it("enables Clear recents only when the session has any", () => {
    expect(markup(view())).toMatch(/id="command-clear-recents"[^>]*disabled/u);
    expect(markup(view({ listing: listing({ recent: ["desk.settings"] }) }))).not.toMatch(
      /id="command-clear-recents"[^>]*disabled/u,
    );
  });

  it("is hidden while it is closed", () => {
    expect(markup(view(), false)).toMatch(/id="command-surface"[^>]*hidden/u);
    expect(markup(view(), true)).not.toMatch(/id="command-surface"[^>]*hidden/u);
  });
});
