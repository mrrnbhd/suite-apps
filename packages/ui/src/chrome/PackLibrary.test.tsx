import { fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatBytes,
  PackLibrary,
  type PackLibraryProps,
} from "./PackLibrary.js";
import type { CataloguePackRow, PackRow } from "./types.js";

const catalogueEntry = (
  overrides: Partial<CataloguePackRow> = {},
): CataloguePackRow => ({
  id: "budget",
  name: "Budget",
  version: "1.0.0",
  description: "Envelopes, accounts and reports.",
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
  capabilities: ["documents"],
  platform: { state: "available", reason: null },
  sizeBytes: 2048,
  ...overrides,
});

const installed = (overrides: Partial<PackRow> = {}): PackRow => ({
  id: "canvas",
  name: "Canvas",
  version: "0.4.0",
  description: "Boards, cards and the book reader.",
  capabilities: ["documents"],
  source: "installed",
  publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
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

function draw(overrides: Partial<PackLibraryProps> = {}) {
  return render(createElement(PackLibrary, props(overrides)));
}

afterEach(() => vi.unstubAllGlobals());

describe("the pack ledger", () => {
  it("draws the search, the count and the shared card in a row", () => {
    draw({ packs: [installed()], catalogue: [catalogueEntry()] });
    expect(
      screen.getByRole("searchbox", { name: "Search apps" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Packs" })).toBeInTheDocument();
    expect(screen.getByText("2 apps")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Canvas/u }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Details for /u })).toHaveLength(2);
  });

  it("opens the first app's record beside the list on a wide surface", () => {
    draw({ packs: [installed()], openPackIds: ["canvas"] });
    const record = screen.getByLabelText("App record");
    expect(record).toHaveTextContent("Canvas");
    expect(record).toHaveTextContent("Publisher");
    expect(record).toHaveTextContent("suite");
    expect(record).toHaveTextContent("aa:bb:cc:dd");
    expect(record).toHaveTextContent("canvas");
    expect(record).toHaveTextContent("Documents");
    expect(record).toHaveTextContent("Open now.");
  });

  it("selects another row and moves the record with it", () => {
    draw({
      packs: [
        installed(),
        installed({ id: "planner", name: "Planner", version: "1.2.0" }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /^Planner/u }));
    const record = screen.getByLabelText("App record");
    expect(record).toHaveTextContent("Planner");
    expect(record).not.toHaveTextContent("Canvas");
  });

  it("offers the host's update and calls install with that version", () => {
    const onInstallPack = vi.fn();
    draw({
      packs: [installed({ update: { id: "canvas", version: "0.5.0" } })],
      onInstallPack,
    });
    expect(screen.getByText("v0.4.0 → v0.5.0")).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Update Canvas to v0.5.0" })[0] as HTMLElement,
    );
    expect(onInstallPack).toHaveBeenCalledWith("canvas", "0.5.0");
  });

  it("keeps every existing job in the record", () => {
    const onOpenPack = vi.fn();
    const onInstallPack = vi.fn();
    const onUninstallPack = vi.fn();
    draw({
      packs: [installed({ olderVersions: ["0.3.1"] })],
      onOpenPack,
      onInstallPack,
      onUninstallPack,
    });
    const record = screen.getByLabelText("App record");
    expect(record).toHaveTextContent("Older versions stay on this device");
    fireEvent.click(screen.getByRole("button", { name: "Open Canvas" }));
    expect(onOpenPack).toHaveBeenCalledWith("canvas");
    fireEvent.click(screen.getByRole("button", { name: "Remove v0.3.1 from Canvas" }));
    expect(onUninstallPack).toHaveBeenCalledWith("canvas", "0.3.1");
  });

  it("offers reinstall in the record", () => {
    const onInstallPack = vi.fn();
    draw({ packs: [installed()], onInstallPack });
    fireEvent.click(screen.getByRole("button", { name: "Reinstall 0.4.0 for Canvas" }));
    expect(onInstallPack).toHaveBeenCalledWith("canvas", "0.4.0");
  });

  it("offers uninstall in the record", () => {
    const onUninstallPack = vi.fn();
    draw({ packs: [installed()], onUninstallPack });
    fireEvent.click(screen.getByRole("button", { name: "Uninstall Canvas v0.4.0" }));
    expect(onUninstallPack).toHaveBeenCalledWith("canvas", "0.4.0");
  });

  it("keeps a failed install on the row as an alert with Retry", () => {
    draw({
      catalogue: [catalogueEntry()],
      installProgress: (id) =>
        id === "budget"
          ? {
              stage: "failed",
              failedStage: "verify",
              detail:
                "The archive does not match the digest the catalogue displayed.",
            }
          : null,
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Verification failed.");
    expect(screen.getByRole("button", { name: "Retry Budget install" })).toBeEnabled();
  });

  it("keeps a denied capability visible with Ask again", () => {
    const onReaskConsent = vi.fn();
    draw({
      packs: [
        installed({
          denials: [{ capability: "recents", label: "recent files" }],
        }),
      ],
      onReaskConsent,
    });
    expect(screen.getAllByText("recent files is off.").length).toBeGreaterThan(
      0,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Ask about recent files for Canvas" }),
    );
    expect(onReaskConsent).toHaveBeenCalledWith("canvas", "recents");
  });

  it("shows a refused catalogue row and its host sentence", () => {
    draw({
      catalogue: [
        catalogueEntry({
          id: "help",
          name: "Help",
          trusted: false,
          refusal: "The publisher is not trusted on this host.",
        }),
      ],
      refusalLabel: () => "Publisher not trusted",
    });
    fireEvent.click(screen.getByRole("button", { name: /^Help/u }));
    expect(screen.getByLabelText("App record")).toHaveTextContent(
      "The publisher is not trusted on this host.",
    );
    expect(
      screen.getAllByRole("button", { name: "Publisher not trusted" })[0],
    ).toBeDisabled();
  });

  it("offers Install for a trusted catalogue entry", () => {
    const onInstallPack = vi.fn();
    draw({ catalogue: [catalogueEntry()], onInstallPack });
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Install v1.0.0 for Budget",
      })[0] as HTMLElement,
    );
    expect(onInstallPack).toHaveBeenCalledWith("budget", "1.0.0");
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
  });

  it("teaches the empty state and keeps Add from a file", () => {
    const onAddPack = vi.fn();
    draw({ packs: [], catalogue: [], cataloguePresent: false, onAddPack });
    expect(screen.getByText("No apps yet")).toBeInTheDocument();
    expect(
      screen.getByText(/Open a signed .suiteminiapp file/u),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Add from a file…",
      })[0] as HTMLElement,
    );
    expect(onAddPack).toHaveBeenCalled();
    expect(
      screen.getByText("No catalogue is configured on this device."),
    ).toBeInTheDocument();
  });

  it("answers a query with the matching row or the no-match sentence", () => {
    draw({
      packs: [installed()],
      catalogue: [catalogueEntry()],
      query: "plan",
    });
    expect(screen.getByText("No app matches “plan”.")).toBeInTheDocument();
  });

  it("selects and focuses the record when a toast asks for an app", () => {
    draw({
      packs: [installed(), installed({ id: "planner", name: "Planner" })],
      focusPackId: "planner",
    });
    const record = screen.getByLabelText("App record");
    expect(record).toHaveTextContent("Planner");
    expect(record).toHaveFocus();
  });

  it("puts focus on the phone sheet's record heading", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    draw({
      packs: [installed(), installed({ id: "planner", name: "Planner" })],
      focusPackId: "planner",
    });
    const dialog = screen.getByRole("dialog", { name: "Planner details" });
    expect(within(dialog).getByRole("heading", { name: "Planner" })).toHaveFocus();
  });

  it("formats an archive size the way the record does", () => {
    expect(formatBytes(0)).toBe("");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});
