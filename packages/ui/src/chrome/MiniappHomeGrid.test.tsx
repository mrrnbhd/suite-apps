import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { homeApps, MiniappHomeGrid, type MiniappHomeGridProps } from "./MiniappHomeGrid.js";
import type { CatalogueMiniappRow, MiniappRow } from "./types.js";

const installed = (overrides: Partial<MiniappRow> = {}): MiniappRow => ({
  id: "canvas",
  name: "Canvas",
  version: "0.4.0",
  description: "Boards, cards and the book reader.",
  capabilities: ["documents"],
  source: "installed",
  publisher: { id: "suite", fingerprint: "aa:bb" },
  update: null,
  olderVersions: [],
  denials: [],
  ...overrides,
});

const catalogue = (overrides: Partial<CatalogueMiniappRow> = {}): CatalogueMiniappRow => ({
  id: "budget",
  name: "Budget",
  version: "1.0.0",
  description: "Envelopes, accounts and reports.",
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb" },
  capabilities: ["documents"],
  platform: { state: "available", reason: null },
  sizeBytes: 2048,
  ...overrides,
});

function props(overrides: Partial<MiniappHomeGridProps> = {}): MiniappHomeGridProps {
  return {
    miniapps: [],
    catalogue: [],
    query: "",
    onQuery: vi.fn(),
    onOpen: vi.fn(),
    onInstall: vi.fn(),
    onUninstall: vi.fn(),
    onReaskConsent: vi.fn(),
    ...overrides,
  };
}

describe("the Home app grid", () => {
  it("draws one tile per app whatever state the two lists are in", () => {
    const apps = homeApps(
      [installed()],
      [catalogue({ id: "canvas", name: "Canvas", version: "0.5.0" }), catalogue()],
    );
    expect(apps.map((app) => app.id)).toEqual(["canvas", "budget"]);
    expect(apps[0]?.status).toBe("installed");
  });

  it("launches an installed app when its tile is pressed", () => {
    const onOpen = vi.fn();
    render(<MiniappHomeGrid {...props({ miniapps: [installed()], onOpen })} />);

    fireEvent.click(screen.getByRole("button", { name: /^Canvas/u }));
    expect(onOpen).toHaveBeenCalledWith("canvas");
  });

  it("opens a catalogue preview for an app that is not installed, then installs", () => {
    const onInstall = vi.fn();
    render(<MiniappHomeGrid {...props({ catalogue: [catalogue()], onInstall })} />);

    fireEvent.click(screen.getByRole("button", { name: /^Budget/u }));
    expect(screen.getByRole("dialog", { name: "Budget details" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Install v1.0.0 for Budget" }));
    expect(onInstall).toHaveBeenCalledWith("budget", "1.0.0");
  });

  it("shows an install's stage on the app tile", () => {
    render(
      <MiniappHomeGrid
        {...props({
          catalogue: [catalogue()],
          installProgress: (id) =>
            id === "budget" ? { stage: "download", receivedBytes: 1024, totalBytes: 2048 } : null,
        })}
      />,
    );

    expect(screen.getByText("Downloading 1.0 KB of 2.0 KB")).toBeInTheDocument();
  });

  it("names a failed stage and keeps the app's install action retryable", () => {
    const onInstall = vi.fn();
    render(
      <MiniappHomeGrid
        {...props({
          catalogue: [catalogue()],
          onInstall,
          installProgress: (id) =>
            id === "budget"
              ? {
                  stage: "failed",
                  failedStage: "extract",
                  detail: "The miniapp could not be written to this device.",
                }
              : null,
        })}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Extraction failed. The miniapp could not be written to this device.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry Budget install" }));
    expect(onInstall).toHaveBeenCalledWith("budget", "1.0.0");
  });

  it("takes the one update action from an update tile", () => {
    const onInstall = vi.fn();
    render(
      <MiniappHomeGrid
        {...props({
          miniapps: [installed({ update: { id: "canvas", version: "0.5.0" } })],
          onInstall,
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Canvas/u }));
    expect(onInstall).toHaveBeenCalledWith("canvas", "0.5.0");
  });

  it("reaches details and uninstall from the tile's menu", () => {
    const onUninstall = vi.fn();
    render(<MiniappHomeGrid {...props({ miniapps: [installed()], onUninstall })} />);

    fireEvent.click(screen.getByRole("button", { name: "Actions for Canvas" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Uninstall" }));
    expect(onUninstall).toHaveBeenCalledWith("canvas", "0.4.0");

    fireEvent.click(screen.getByRole("button", { name: "Actions for Canvas" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Details" }));
    expect(screen.getByRole("dialog", { name: "Canvas details" })).toBeInTheDocument();
  });

  it("keeps the search and no second installed/catalogue split", () => {
    const onQuery = vi.fn();
    const first = render(
      <MiniappHomeGrid
        {...props({ miniapps: [installed()], catalogue: [catalogue()], onQuery })}
      />,
    );

    fireEvent.change(screen.getByRole("searchbox", { name: "Search apps" }), {
      target: { value: "bud" },
    });
    expect(onQuery).toHaveBeenCalledWith("bud");
    first.unmount();

    render(
      <MiniappHomeGrid
        {...props({ miniapps: [installed()], catalogue: [catalogue()], query: "bud" })}
      />,
    );
    expect(screen.getByRole("button", { name: /^Budget/u })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Canvas/u })).not.toBeInTheDocument();
  });

  it("says what to do when there is nothing to show", () => {
    render(<MiniappHomeGrid {...props()} />);
    expect(
      screen.getByText(
        "No apps are installed or available yet. Add one from the catalogue or a signed file.",
      ),
    ).toBeInTheDocument();
  });

  it("marks a refused catalogue app unavailable and keeps its sentence", () => {
    const refusal = "The publisher is not trusted on this superapp.";
    render(
      <MiniappHomeGrid
        {...props({
          catalogue: [catalogue({ trusted: false, refusal })],
          refusalLabel: () => "Publisher not trusted",
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Budget/u }));
    expect(screen.getByText(refusal)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publisher not trusted" })).toBeDisabled();
  });
});
