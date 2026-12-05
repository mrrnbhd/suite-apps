import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShelf, type AppShelfProps } from "./AppShelf.js";
import type { MiniappRow } from "./types.js";

const installed = (overrides: Partial<MiniappRow> = {}): MiniappRow => ({
  id: "canvas",
  name: "Canvas",
  version: "0.4.0",
  description: "Boards, cards and the book reader.",
  capabilities: ["documents"],
  color: "var(--hue-blue)",
  source: "installed",
  publisher: { id: "suite", fingerprint: "aa:bb" },
  update: null,
  olderVersions: [],
  denials: [],
  ...overrides,
});

function props(overrides: Partial<AppShelfProps> = {}): AppShelfProps {
  return {
    miniapps: [],
    onOpen: vi.fn(),
    onAddApps: vi.fn(),
    ...overrides,
  };
}

describe("the launcher shelf", () => {
  it("draws one mark tile per installed app and opens it", () => {
    const onOpen = vi.fn();
    render(<AppShelf {...props({ miniapps: [installed()], onOpen })} />);

    expect(screen.getByRole("group", { name: "Apps shelf, 1 app" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open Canvas" }));
    expect(onOpen).toHaveBeenCalledWith("canvas");
    expect(screen.getByRole("button", { name: "Add apps" })).toBeInTheDocument();
  });

  it("sends Add apps to the catalogue rather than opening a second library", () => {
    const onAddApps = vi.fn();
    render(<AppShelf {...props({ miniapps: [installed()], onAddApps })} />);

    fireEvent.click(screen.getByRole("button", { name: "Add apps" }));
    expect(onAddApps).toHaveBeenCalledTimes(1);
  });

  it("keeps the catalogue and file install reachable with no apps", () => {
    const onAddApps = vi.fn();
    const onAddMiniapp = vi.fn();
    render(<AppShelf {...props({ onAddApps, onAddMiniapp })} />);

    expect(screen.getByRole("group", { name: "Apps shelf, 0 apps" })).toBeInTheDocument();
    expect(screen.getByText("No apps yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add apps" }));
    expect(onAddApps).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Install from a file…" }));
    expect(onAddMiniapp).toHaveBeenCalledTimes(1);
  });

  it("uses the initial only for an app with no official artwork", () => {
    const { container } = render(
      <AppShelf {...props({ miniapps: [installed({ id: "workshop", name: "Workshop" })] })} />,
    );
    expect(container.querySelector('[data-initial="W"]')).toBeInTheDocument();
  });

  it("reports a failed file install without losing the shelf", async () => {
    const onError = vi.fn();
    render(
      <AppShelf
        {...props({
          onAddMiniapp: () => Promise.reject(new Error("The file was refused.")),
          onError,
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Install from a file…" }));
    await Promise.resolve();
    expect(onError).toHaveBeenCalled();
  });
});
