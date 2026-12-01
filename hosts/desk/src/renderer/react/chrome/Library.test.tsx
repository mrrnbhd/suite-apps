import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CatalogueEntry, PackSummary, ShellState } from "../../../shared.js";
import type { ChromeActions } from "./bridge.js";
import { formatBytes, Library, refusalActionLabel } from "./Library.js";

const catalogueEntry = (overrides: Partial<CatalogueEntry> = {}): CatalogueEntry => ({
  id: "canvas",
  name: "Canvas",
  version: "0.2.0",
  description: "Draw things.",
  entry: "index.html",
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb" },
  capabilities: ["documents"],
  platform: { state: "available", reason: null },
  sizeBytes: 2048,
  updateAvailable: false,
  ...overrides,
});

const installed = (overrides: Partial<PackSummary> = {}): PackSummary => ({
  id: "canvas",
  name: "Canvas",
  version: "0.1.0",
  description: "Draw things.",
  entry: "index.html",
  capabilities: ["documents"],
  source: "installed",
  publisher: { id: "suite", fingerprint: "aa:bb" },
  ...overrides,
});

function shellState(overrides: Partial<ShellState> = {}): ShellState {
  return {
    tabs: [],
    activeTabId: null,
    surface: "launcher",
    firstRun: false,
    screens: [],
    screenList: [],
    homeScreenId: "desk-home",
    screenManagerNote: null,
    packs: [],
    catalogue: [],
    catalogueSource: "The local catalogue directory is in use.",
    installedVersions: [],
    theme: {
      preset: "suite",
      mode: "dark",
      source: "system",
      density: "cozy",
      values: {},
      scale: {},
    },
    themeChoices: [],
    notice: null,
    reminderStatus: null,
    relay: {
      state: "off",
      on: false,
      address: null,
      fingerprint: null,
      code: null,
      consoleUrl: null,
      restartCount: 0,
      lastError: null,
    },
    packMenu: null,
    ...overrides,
  } as ShellState;
}

function actions(): ChromeActions {
  return {
    api: {} as ChromeActions["api"],
    run: vi.fn(),
    runAction: vi.fn(),
    runRelay: vi.fn(),
    notify: vi.fn(),
  };
}

function markup(state: ShellState, query = ""): string {
  return renderToStaticMarkup(
    createElement(Library, { state, query, onQuery: vi.fn(), actions: actions() }),
  );
}

describe("the pack library", () => {
  it("keeps the widget's search, heading and Add pack controls", () => {
    const html = markup(shellState({ packs: [installed()] }));
    for (const fragment of [
      'class="search"',
      "Search packs",
      'placeholder="Search packs…"',
      "<h2>Packs</h2>",
      "Packs arrive from the signed catalogue or as a .suitepack file.",
      'class="muted catalogue-source"',
      "The local catalogue directory is in use.",
      'class="install"',
      "Add pack…",
      "Rotate a key…",
      "Add revocation…",
      'class="trust-actions"',
    ]) {
      expect(html).toContain(fragment);
    }
  });

  it("draws an installed pack's card, mark, version and capabilities", () => {
    const html = markup(shellState({ packs: [installed()] }));
    expect(html).toContain('class="tile"');
    expect(html).toContain('class="card"');
    expect(html).toContain('title="Open Canvas"');
    expect(html).toContain('class="card-dot"');
    expect(html).toContain("hsl(");
    expect(html).toContain("v0.1.0");
    expect(html).toContain("installed");
    expect(html).toContain("Draw things.");
    expect(html).toContain("documents");
    expect(html).toContain("More details");
    expect(html).toContain("Publisher suite · key aa:bb");
    expect(html).toContain("Uninstall");
  });

  it("marks a development pack dev and offers no update for it", () => {
    const html = markup(
      shellState({
        packs: [installed({ source: "development", publisher: null })],
        catalogue: [catalogueEntry({ version: "9.0.0" })],
      }),
    );
    expect(html).toContain("pill pill-dev");
    expect(html).toContain("Loaded from an unsigned development directory");
    expect(html).not.toContain("Update to v9.0.0");
  });

  it("offers the highest trusted update instead of a generic install", () => {
    const html = markup(
      shellState({
        packs: [installed()],
        catalogue: [
          catalogueEntry({ version: "0.3.0", trusted: false }),
          catalogueEntry({ version: "0.4.0" }),
        ],
      }),
    );
    expect(html).toContain("pill pill-update");
    expect(html).toContain("Update to v0.4.0");
    // The installed id is not repeated as a catalogue card.
    expect(html.match(/title="Open Canvas"/gu)).toHaveLength(1);
    expect(html).not.toContain("Install v0.4.0");
  });

  it("lists a refused entry with its sentence and no install action", () => {
    const html = markup(
      shellState({
        catalogue: [
          catalogueEntry({
            trusted: false,
            refusal: "The publisher is not trusted on this host.",
          }),
        ],
      }),
    );
    expect(html).toContain("pill pill-refused");
    expect(html).toContain("refused");
    expect(html).toContain("The publisher is not trusted on this host.");
    expect(html).toContain("Publisher not trusted");
    expect(html).not.toContain("Install v0.2.0");
    expect(html.match(/disabled/gu)?.length).toBeGreaterThanOrEqual(1);
  });

  it("lists an unavailable entry with its reason and a disabled action", () => {
    const html = markup(
      shellState({
        catalogue: [
          catalogueEntry({
            platform: { state: "unavailable", reason: "This pack needs a newer Suite Desk." },
          }),
        ],
      }),
    );
    expect(html).toContain("unavailable");
    expect(html).toContain("This pack needs a newer Suite Desk.");
    expect(html).toContain("Not available on this host");
  });

  it("offers Install for a trusted available catalogue entry", () => {
    const html = markup(shellState({ catalogue: [catalogueEntry()] }));
    expect(html).toContain("Install v0.2.0");
    expect(html).toContain("2.0 KB");
    expect(html).toContain("Draw things.");
    // A catalogue card never offers a second install path for an installed id.
    expect(html).not.toContain("Reinstall v");
    expect(html).not.toContain("Update to v");
    expect(html).not.toContain("Installed v");

    const undescribed = markup(shellState({ catalogue: [catalogueEntry({ description: null })] }));
    expect(undescribed).toContain("A signed pack in the catalogue.");
  });

  it("keeps the empty states and the unique pack count", () => {
    const empty = markup(shellState());
    expect(empty).toContain(
      "No packs are available from the catalogue. Use Add pack… to install a signed .suitepack file.",
    );
    expect(empty).not.toContain("pack</span>");

    const count = markup(
      shellState({
        packs: [installed()],
        catalogue: [catalogueEntry({ id: "planner", name: "Planner" })],
      }),
    );
    expect(count).toContain("2 packs");

    const noInstalled = markup(shellState({ catalogue: [catalogueEntry({ id: "planner" })] }));
    expect(noInstalled).toContain(
      "No packs are installed. Add a signed pack or install one from the catalogue below.",
    );
  });

  it("answers a query with the matching cards or the no-match sentence", () => {
    const state = shellState({
      packs: [installed()],
      catalogue: [catalogueEntry({ id: "planner", name: "Planner" })],
    });
    const matching = markup(state, "plan");
    expect(matching).toContain("Install v0.2.0");
    expect(matching).not.toContain('title="Open Canvas"');

    const none = markup(state, "nothing");
    expect(none).toContain("No pack matches “nothing”.");
  });

  it("shows a denied capability and its re-ask on the card", () => {
    const html = markup(
      shellState({
        packs: [
          installed({
            consent: [
              {
                capability: "recents",
                tier: "first-use",
                answer: "denied",
                reason: "The person said no.",
                answeredAt: 1,
              },
            ],
          }),
        ],
      }),
    );
    expect(html).toContain("You denied recent files.");
    expect(html).toContain("Ask again about recent files");
  });

  it("lists an older version with Remove beside the current one", () => {
    const html = markup(
      shellState({
        packs: [installed()],
        installedVersions: [
          { id: "canvas", version: "0.1.0", current: true },
          { id: "canvas", version: "0.0.9", current: false },
        ],
      }),
    );
    expect(html).toContain("Remove v0.0.9");
  });

  it("names the reason a refused action cannot install", () => {
    expect(refusalActionLabel({ refusal: "This pack is not available on this host." })).toBe(
      "Not available on this host",
    );
    expect(refusalActionLabel({ refusal: "This pack needs a newer Suite Desk." })).toBe(
      "Needs a newer Suite Desk",
    );
    expect(refusalActionLabel({ refusal: "The publisher is unknown." })).toBe(
      "Publisher not trusted",
    );
    expect(refusalActionLabel({ refusal: "Something else." })).toBe("Cannot install");
  });

  it("formats an archive size the way the card did", () => {
    expect(formatBytes(0)).toBe("");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});
