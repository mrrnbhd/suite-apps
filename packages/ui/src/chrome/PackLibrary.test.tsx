import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatBytes, PackLibrary, type PackLibraryProps } from "./PackLibrary.js";
import type { CataloguePackRow, PackRow } from "./types.js";

const catalogueEntry = (overrides: Partial<CataloguePackRow> = {}): CataloguePackRow => ({
  id: "canvas",
  name: "Canvas",
  version: "0.2.0",
  description: "Draw things.",
  color: "hsl(210 68% 62%)",
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb" },
  capabilities: ["documents"],
  platform: { state: "available", reason: null },
  sizeBytes: 2048,
  ...overrides,
});

const installed = (overrides: Partial<PackRow> = {}): PackRow => ({
  id: "canvas",
  name: "Canvas",
  version: "0.1.0",
  description: "Draw things.",
  capabilities: ["documents"],
  color: "hsl(210 68% 62%)",
  source: "installed",
  publisher: { id: "suite", fingerprint: "aa:bb" },
  update: null,
  olderVersions: [],
  denials: [],
  ...overrides,
});

function props(overrides: Partial<PackLibraryProps> = {}): PackLibraryProps {
  return {
    packs: [],
    catalogue: [],
    cataloguePresent: true,
    catalogueSource: "The local catalogue directory is in use.",
    query: "",
    onQuery: vi.fn(),
    onOpenPack: vi.fn(),
    onInstallPack: vi.fn(),
    onReaskConsent: vi.fn(),
    onUninstallPack: vi.fn(),
    onAddPack: vi.fn(),
    onRotateKey: vi.fn(),
    onAddRevocation: vi.fn(),
    ...overrides,
  };
}

function markup(overrides: Partial<PackLibraryProps> = {}): string {
  return renderToStaticMarkup(createElement(PackLibrary, props(overrides)));
}

describe("the pack library", () => {
  it("keeps the widget's search, heading and Add pack controls", () => {
    const html = markup({ packs: [installed()] });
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
    const html = markup({ packs: [installed()] });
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
    const html = markup({
      packs: [installed({ source: "development", publisher: null, update: null })],
      catalogue: [catalogueEntry({ id: "planner", name: "Planner", version: "9.0.0" })],
    });
    expect(html).toContain("pill pill-dev");
    expect(html).toContain("Loaded from an unsigned development directory");
    expect(html).not.toContain("Update to v9.0.0");
  });

  it("offers the update the host resolved instead of a generic install", () => {
    const html = markup({
      packs: [installed({ update: { id: "canvas", version: "0.4.0" } })],
      catalogue: [],
    });
    expect(html).toContain("pill pill-update");
    expect(html).toContain("Update to v0.4.0");
    // The installed id is not repeated as a catalogue card.
    expect(html.match(/title="Open Canvas"/gu)).toHaveLength(1);
    expect(html).not.toContain("Install v0.4.0");
  });

  it("lists a refused entry with its sentence and no install action", () => {
    const html = markup({
      catalogue: [
        catalogueEntry({
          trusted: false,
          refusal: "The publisher is not trusted on this host.",
        }),
      ],
      refusalLabel: () => "Publisher not trusted",
    });
    expect(html).toContain("pill pill-refused");
    expect(html).toContain("refused");
    expect(html).toContain("The publisher is not trusted on this host.");
    expect(html).toContain("Publisher not trusted");
    expect(html).not.toContain("Install v0.2.0");
    expect(html.match(/disabled/gu)?.length).toBeGreaterThanOrEqual(1);
  });

  it("lists an unavailable entry with its reason and a disabled action", () => {
    const html = markup({
      catalogue: [
        catalogueEntry({
          platform: { state: "unavailable", reason: "This pack needs a newer Suite Desk." },
        }),
      ],
    });
    expect(html).toContain("unavailable");
    expect(html).toContain("This pack needs a newer Suite Desk.");
    expect(html).toContain("Not available on this host");
  });

  it("offers Install for a trusted available catalogue entry", () => {
    const html = markup({ catalogue: [catalogueEntry()] });
    expect(html).toContain("Install v0.2.0");
    expect(html).toContain("2.0 KB");
    expect(html).toContain("Draw things.");
    // A catalogue card never offers a second install path for an installed id.
    expect(html).not.toContain("Reinstall v");
    expect(html).not.toContain("Update to v");
    expect(html).not.toContain("Installed v");

    const undescribed = markup({ catalogue: [catalogueEntry({ description: null })] });
    expect(undescribed).toContain("A signed pack in the catalogue.");
  });

  it("keeps the empty states and the unique pack count", () => {
    const empty = markup({ cataloguePresent: false });
    expect(empty).toContain(
      "No packs are available from the catalogue. Use Add pack… to install a signed .suitepack file.",
    );
    expect(empty).not.toContain("pack</span>");

    const count = markup({
      packs: [installed()],
      catalogue: [catalogueEntry({ id: "planner", name: "Planner" })],
    });
    expect(count).toContain("2 packs");

    const noInstalled = markup({ catalogue: [catalogueEntry({ id: "planner" })] });
    expect(noInstalled).toContain(
      "No packs are installed. Add a signed pack or install one from the catalogue below.",
    );
  });

  it("does not call an all-installed catalogue empty", () => {
    // The host filters installed ids out of the catalogue rows, so the filtered list is
    // empty on a device that installed every pack. The whole catalogue is not empty, and
    // the sentence belongs only to the actually empty source.
    const html = markup({
      packs: [installed()],
      catalogue: [],
      cataloguePresent: true,
    });
    expect(html).not.toContain("No packs are available from the catalogue.");
    expect(html).toContain('title="Open Canvas"');
    expect(html).toContain("1 pack");
  });

  it("answers a query with the matching cards or the no-match sentence", () => {
    const state = {
      packs: [installed()],
      catalogue: [catalogueEntry({ id: "planner", name: "Planner" })],
    };
    const matching = markup({ ...state, query: "plan" });
    expect(matching).toContain("Install v0.2.0");
    expect(matching).not.toContain('title="Open Canvas"');

    const none = markup({ ...state, query: "nothing" });
    expect(none).toContain("No pack matches “nothing”.");
  });

  it("shows a denied capability and its re-ask on the card", () => {
    const html = markup({
      packs: [
        installed({
          denials: [{ capability: "recents", label: "recent files" }],
        }),
      ],
    });
    expect(html).toContain("You denied recent files.");
    expect(html).toContain("Ask again about recent files");
  });

  it("lists an older version with Remove beside the current one", () => {
    const html = markup({
      packs: [installed({ olderVersions: ["0.0.9"] })],
    });
    expect(html).toContain("Remove v0.0.9");
  });

  it("uses the host's refusal label and a neutral fallback", () => {
    const refused = markup({
      catalogue: [catalogueEntry({ trusted: false, refusal: "Unknown publisher." })],
      refusalLabel: () => "Publisher not trusted",
    });
    expect(refused).toContain("Publisher not trusted");

    const neutral = markup({
      catalogue: [catalogueEntry({ trusted: false, refusal: "Unknown publisher." })],
    });
    expect(neutral).toContain("Cannot install");
    expect(neutral).not.toContain("Needs a newer Suite Desk");
  });

  it("shows the stage on the catalogue card that started the install", () => {
    const html = markup({
      catalogue: [catalogueEntry()],
      installProgress: (id) =>
        id === "canvas"
          ? { stage: "download", receivedBytes: 1024, totalBytes: 2048 }
          : null,
    });

    expect(html).toContain("Downloading 1.0 KB of 2.0 KB");
    expect(html).toContain('role="status"');
    expect(html).toContain("install-progress");
  });

  it("keeps a failed install on the same card and leaves it retryable", () => {
    const html = markup({
      catalogue: [catalogueEntry()],
      installProgress: (id) =>
        id === "canvas"
          ? {
              stage: "failed",
              failedStage: "extract",
              detail: "The pack could not be written to its install root.",
            }
          : null,
    });

    expect(html).toContain("Extraction failed. The pack could not be written");
    expect(html).toContain('role="alert"');
    expect(html).toContain("Install v0.2.0");
    expect(html).not.toMatch(/disabled=""[^>]*>Install v0\.2\.0/u);
  });

  it("shows an update's stage on the installed card", () => {
    const html = markup({
      packs: [installed({ update: { id: "canvas", version: "0.4.0" } })],
      installProgress: (id) =>
        id === "canvas" ? { stage: "verify" } : null,
    });

    expect(html).toContain("Verifying the signature");
    expect(html).toContain("Update to v0.4.0");
  });

  it("formats an archive size the way the card did", () => {
    expect(formatBytes(0)).toBe("");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});
