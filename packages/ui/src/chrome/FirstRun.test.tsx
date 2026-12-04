import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FirstRun, type FirstRunInstall, type FirstRunPack, type FirstRunTheme } from "./FirstRun.js";

const theme: FirstRunTheme = { preset: "suite", mode: "light", density: "cozy" };
const canvas: FirstRunPack = { id: "canvas", name: "Canvas" };
const planner: FirstRunPack = { id: "planner", name: "Planner" };
const packs = [canvas, planner];

function renderFirstRun(overrides: Partial<Parameters<typeof FirstRun>[0]> = {}) {
  const props = {
    packs,
    theme,
    onThemeChange: vi.fn(),
    onInstall: vi.fn(async (id: string) => ({ id, ok: true, detail: "Installed" })),
    onComplete: vi.fn(),
    ...overrides,
  };
  return { ...render(<FirstRun {...props} />), props };
}

describe("FirstRun", () => {
  afterEach(() => {
    cleanup();
  });

  it("selects every available app, including one the catalogue answers after the first paint", () => {
    const { rerender } = render(
      <FirstRun
        packs={[]}
        catalogueState="loading"
        theme={theme}
        onThemeChange={vi.fn()}
        onInstall={vi.fn()}
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Reading the app catalogue");

    rerender(
      <FirstRun
        packs={packs}
        theme={theme}
        onThemeChange={vi.fn()}
        onInstall={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /^Canvas/u })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^Planner/u })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("2 selected")).toBeInTheDocument();
  });

  it("does not preselect an installed, update or unavailable app", () => {
    renderFirstRun({
      packs: [
        canvas,
        { ...planner, status: "installed" },
        { id: "budget", name: "Budget", status: "update" },
        { id: "help", name: "Help", status: "unavailable" },
      ],
    });

    expect(screen.getByRole("button", { name: /^Planner/u })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: /^Budget/u })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: /^Help/u })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("1 selected")).toBeInTheDocument();
  });

  it("keeps a choice the person made when the host repaints the catalogue", () => {
    const { rerender } = renderFirstRun();
    fireEvent.click(screen.getByRole("button", { name: /^Planner/u }));

    rerender(
      <FirstRun
        packs={[...packs]}
        theme={theme}
        onThemeChange={vi.fn()}
        onInstall={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /^Planner/u })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByText("1 selected")).toBeInTheDocument();
  });

  it("finishes straight to Home when no app is chosen", () => {
    const { props } = renderFirstRun();
    fireEvent.click(screen.getByRole("button", { name: "Skip choosing for now" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Home" }));

    expect(props.onComplete).toHaveBeenCalledTimes(1);
    expect(props.onInstall).not.toHaveBeenCalled();
  });

  it("shows each row's stage in the install list instead of one spinner", () => {
    renderFirstRun({
      initialStep: "install",
      initialSelected: ["canvas", "planner"],
      initialRows: [
        { id: "canvas", state: "installing", detail: "Installing…" },
        { id: "planner", state: "installing", detail: "Installing…" },
      ],
      installProgress: (id) =>
        id === "canvas"
          ? { stage: "download", receivedBytes: 1024, totalBytes: 2048 }
          : { stage: "extract" },
    });

    expect(screen.getByText("Downloading 1.0 KB of 2.0 KB")).toBeInTheDocument();
    expect(screen.getByText("Extracting the app")).toBeInTheDocument();
    expect(screen.queryByText("Installing…")).not.toBeInTheDocument();
  });

  it("shows the catalogue's own sentence and never completes while it is unknown", () => {
    const onComplete = vi.fn();
    const onRefreshCatalogue = vi.fn();
    renderFirstRun({
      packs: [],
      catalogueState: "error",
      catalogueError: "The published catalogue could not be fetched: offline.",
      onRefreshCatalogue,
      onComplete,
    });

    expect(screen.getByRole("alert")).toHaveTextContent("offline");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefreshCatalogue).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("shows a loading line instead of an empty picker", () => {
    renderFirstRun({ packs: [], catalogueState: "loading" });

    expect(screen.getByRole("status")).toHaveTextContent("Reading the app catalogue");
    expect(screen.queryByText(/no apps for this device/u)).not.toBeInTheDocument();
  });

  it("offers Refresh when the catalogue is ready but empty", () => {
    const onRefreshCatalogue = vi.fn();
    renderFirstRun({ packs: [], onRefreshCatalogue });

    expect(screen.getByText(/no apps for this device/u)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefreshCatalogue).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("does not finish from the appearance step while the catalogue is unknown", () => {
    const onComplete = vi.fn();
    renderFirstRun({
      packs: [],
      catalogueState: "error",
      catalogueError: "offline",
      initialStep: "appearance",
      onComplete,
    });

    const home = screen.getByRole("button", { name: "Continue to Home" });
    expect(home).toBeDisabled();
    fireEvent.click(home);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("shows a refused install and retries only the failed app", async () => {
    const onInstall = vi.fn(async (id: string) =>
      id === "planner"
        ? { id, ok: false, detail: "Signature refused" }
        : { id, ok: true, detail: "Installed" },
    );
    renderFirstRun({ onInstall });

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Install 2 apps" }));

    await screen.findByText("Signature refused");
    expect(screen.getByRole("heading", { name: "Planner didn’t install." })).toBeVisible();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(onInstall).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Retry failed" }));
    await waitFor(() => expect(onInstall).toHaveBeenCalledTimes(3));
    expect(onInstall).toHaveBeenLastCalledWith("planner");
  });

  it("does not draw a fake progressbar while an install is in flight", async () => {
    let finish: (value: FirstRunInstall) => void = () => undefined;
    const onInstall = vi.fn(
      () =>
        new Promise<FirstRunInstall>((resolve) => {
          finish = resolve;
        }),
    );
    renderFirstRun({ packs: [canvas], onInstall });

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Install 1 app" }));

    expect(await screen.findByText("Installing…")).toBeVisible();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    finish({ id: "canvas", ok: true, detail: "Installed" });
    expect(await screen.findByText("You’re set.")).toBeVisible();
  });

  it("reviews the app in plain words, not the catalogue's spec sheet", () => {
    renderFirstRun({
      packs: [
        {
          ...canvas,
          description: "Boards and cards",
          publisher: "suite.run",
          publisherFingerprint: "9f2c 41a0",
          capabilities: ["documents", "identity.pack"],
        },
        { ...planner, capabilities: [] },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Boards and cards")).toBeVisible();
    expect(screen.getByText(/Signed by suite\.run\./u)).toBeVisible();
    expect(screen.getByText(/Key fingerprint 9f2c 41a0/u)).toBeVisible();
    expect(screen.getAllByText(/Key fingerprint/u)).toHaveLength(1);
    expect(screen.getAllByText(/Verified against the signed catalogue/u)).toHaveLength(2);
    expect(screen.getByText("Keeps its own documents on this device")).toBeVisible();
    expect(screen.getByText("Uses a key derived for this app")).toBeVisible();
    expect(screen.queryByText("identity.pack")).not.toBeInTheDocument();
    expect(screen.queryByText("no capabilities")).not.toBeInTheDocument();
    expect(screen.queryByText("canvas")).not.toBeInTheDocument();
  });

  it("shows the publisher without inventing a fingerprint the host did not supply", () => {
    renderFirstRun({ packs: [{ ...canvas, publisher: "suite.run" }] });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText(/Signed by suite\.run\./u)).toBeVisible();
    expect(screen.queryByText(/Key fingerprint/u)).not.toBeInTheDocument();
  });

  it("draws the app's official mark in the chooser and the review", () => {
    renderFirstRun();

    // The chooser card uses Canvas's artwork in the themed tile, not a letter.
    expect(
      screen.getByRole("button", { name: /^Canvas/u }).querySelector("svg"),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const tile = screen.getByText("Canvas").closest("li");
    expect(tile?.querySelector("svg")).not.toBeNull();
  });

  it("uses the install tiles and the real action as the theme preview", () => {
    renderFirstRun();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("heading", { name: "What this installs" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Install 2 apps" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Later" })).not.toBeInTheDocument();
    const tile = screen.getByText("Canvas").closest("li");
    expect(tile?.className).toContain("--control-padding-x");
  });

  it("keeps follow-the-system as a choice and sends it to the host", () => {
    const onThemeChange = vi.fn();
    renderFirstRun({ onThemeChange });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Follow the system" }));

    expect(onThemeChange).toHaveBeenCalledWith({
      preset: "suite",
      mode: "system",
      density: "cozy",
    });
  });

  it("keeps follow-the-system when another appearance choice changes", () => {
    const onThemeChange = vi.fn();
    renderFirstRun({
      theme: { preset: "suite", mode: "system", density: "cozy" },
      onThemeChange,
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));

    expect(onThemeChange).toHaveBeenCalledWith({
      preset: "suite",
      mode: "system",
      density: "compact",
    });
  });

  it("shows a completion failure instead of leaving the wizard silent", async () => {
    const onComplete = vi.fn(() => Promise.reject(new Error("The data root is read-only.")));
    renderFirstRun({ onComplete });

    fireEvent.click(screen.getByRole("button", { name: "Skip choosing for now" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Home" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("read-only");
  });
});
