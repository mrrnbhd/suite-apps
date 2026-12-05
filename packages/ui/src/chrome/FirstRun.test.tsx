import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FirstRun,
  type FirstRunInstall,
  type FirstRunMiniapp,
  type FirstRunTheme,
} from "./FirstRun.js";

const theme: FirstRunTheme = { preset: "suite", mode: "light", density: "cozy" };
const canvas: FirstRunMiniapp = { id: "canvas", name: "Canvas" };
const planner: FirstRunMiniapp = { id: "planner", name: "Planner" };
const miniapps = [canvas, planner];

function renderFirstRun(overrides: Partial<Parameters<typeof FirstRun>[0]> = {}) {
  const props = {
    miniapps,
    theme,
    onThemeChange: vi.fn(),
    onInstall: vi.fn(async (id: string) => ({ id, ok: true, detail: "Installed" })),
    onComplete: vi.fn(),
    ...overrides,
  };
  return { ...render(<FirstRun {...props} />), props };
}

function makePhone(matches = true) {
  const query = {
    matches,
    media: "(max-width: 767px)",
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => query),
  );
}

/** The action note is a `<p>` with a `<strong>` count, so match its leading text. */
function actionNote(text: string): HTMLElement {
  return screen.getByText(
    (_, element) =>
      element?.tagName === "P" &&
      element.classList.contains("first-run__note") &&
      element.textContent?.trim().startsWith(text) === true,
  );
}

describe("FirstRun", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("selects every available app, including one the catalogue answers after the first paint", () => {
    const { rerender } = render(
      <FirstRun
        miniapps={[]}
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
        miniapps={miniapps}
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
    expect(actionNote("2 of 2 chosen")).toBeInTheDocument();
  });

  it("does not preselect an installed, update or unavailable app", () => {
    renderFirstRun({
      miniapps: [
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
    expect(actionNote("1 of 4 chosen")).toBeInTheDocument();
    expect(screen.getByText("Not available on this device")).toBeInTheDocument();
  });

  it("keeps a choice the person made when the superapp repaints the catalogue", () => {
    const { rerender } = renderFirstRun();
    fireEvent.click(screen.getByRole("button", { name: /^Planner/u }));

    rerender(
      <FirstRun
        miniapps={[...miniapps]}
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
    expect(actionNote("1 of 2 chosen")).toBeInTheDocument();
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

    expect(screen.getAllByText(/Downloading 1\.0 KB of 2\.0 KB/u).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Extracting the app/u).length).toBeGreaterThan(0);
    expect(screen.queryByText("Installing…")).not.toBeInTheDocument();
  });

  it("shows the catalogue's own sentence and still lets a person skip a refused index", () => {
    const onComplete = vi.fn();
    const onRefreshCatalogue = vi.fn();
    renderFirstRun({
      miniapps: [],
      catalogueState: "error",
      catalogueError: "The published catalogue could not be fetched: offline.",
      onRefreshCatalogue,
      onComplete,
    });

    expect(screen.getByRole("alert")).toHaveTextContent("offline");
    // A refused index falls back to the local directory, so first run may go on.
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Skip choosing for now" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefreshCatalogue).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("waits for the catalogue while it is still loading", () => {
    renderFirstRun({ miniapps: [], catalogueState: "loading" });

    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Skip choosing for now" })).toBeDisabled();
  });

  it("shows a loading line instead of an empty picker", () => {
    renderFirstRun({ miniapps: [], catalogueState: "loading" });

    expect(screen.getByRole("status")).toHaveTextContent("Reading the app catalogue");
    expect(screen.queryByText(/no apps for this device/u)).not.toBeInTheDocument();
  });

  it("offers Refresh when the catalogue is ready but empty", () => {
    const onRefreshCatalogue = vi.fn();
    renderFirstRun({ miniapps: [], onRefreshCatalogue });

    expect(screen.getByText(/no apps for this device/u)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefreshCatalogue).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("finishes from the appearance step after a refused index", () => {
    const onComplete = vi.fn();
    renderFirstRun({
      miniapps: [],
      catalogueState: "error",
      catalogueError: "offline",
      initialStep: "appearance",
      onComplete,
    });

    const home = screen.getByRole("button", { name: "Continue to Home" });
    expect(home).toBeEnabled();
    fireEvent.click(home);
    expect(onComplete).toHaveBeenCalledTimes(1);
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
    expect(actionNote("1 of 2 installed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry Planner" }));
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
    renderFirstRun({ miniapps: [canvas], onInstall });

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Install 1 app" }));

    expect(await screen.findByText("Installing…")).toBeVisible();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    finish({ id: "canvas", ok: true, detail: "Installed" });
    expect(await screen.findByText("You’re set.")).toBeVisible();
    expect(screen.getByText("Continue to Home")).toBeEnabled();
  });

  it("reviews the app in plain words behind Details, not the catalogue's spec sheet", () => {
    renderFirstRun({
      miniapps: [
        {
          ...canvas,
          description: "Boards and cards",
          publisher: "suite.run",
          publisherFingerprint: "9f2c 41a0",
          capabilities: ["documents", "identity.miniapp"],
        },
        { ...planner, capabilities: [] },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.queryByText(/Key fingerprint/u)).not.toBeInTheDocument();
    expect(screen.queryByText(/Keeps its own documents/u)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Details for Canvas" }));
    const details = screen.getByRole("region", { name: "Canvas details" });

    expect(screen.getByText("Boards and cards")).toBeVisible();
    expect(within(details).getByText("Publisher")).toBeVisible();
    expect(within(details).getAllByText(/suite\.run/u).length).toBeGreaterThan(0);
    expect(within(details).getByText(/9f2c 41a0/u)).toBeVisible();
    expect(within(details).getByText("canvas")).toBeVisible();
    expect(within(details).getByText("Keeps its own documents on this device")).toBeVisible();
    expect(within(details).getByText("Uses a key derived for this app")).toBeVisible();
    expect(within(details).queryByText("identity.miniapp")).not.toBeInTheDocument();
    expect(
      within(details).getByText(/Signature verified against the signed catalogue/u),
    ).toBeVisible();
  });

  it("closes Details with Escape and returns focus to its trigger", () => {
    renderFirstRun();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const trigger = screen.getByRole("button", { name: "Details for Canvas" });
    fireEvent.click(trigger);

    expect(screen.getByRole("region", { name: "Canvas details" })).toBeVisible();
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("region", { name: "Canvas details" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("shows the publisher without inventing a fingerprint the superapp did not supply", () => {
    renderFirstRun({ miniapps: [{ ...canvas, publisher: "suite.run" }] });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Details for Canvas" }));

    const details = screen.getByRole("region", { name: "Canvas details" });
    expect(within(details).getAllByText(/suite\.run/u).length).toBeGreaterThan(0);
    expect(within(details).queryByText(/Key fingerprint/u)).not.toBeInTheDocument();
  });

  it("opens the same Details as a modal sheet at phone width and returns focus on Escape", () => {
    makePhone();
    renderFirstRun({ initialStep: "appearance" });
    const trigger = screen.getByRole("button", { name: "Details for Canvas" });
    expect(trigger).toHaveAttribute("aria-controls", "first-run-details-sheet");
    fireEvent.click(trigger);

    const sheet = screen.getByRole("dialog", { name: "Canvas" });
    expect(sheet).toBeVisible();
    expect(sheet).toHaveAttribute("id", "first-run-details-sheet");
    expect(document.getElementById(trigger.getAttribute("aria-controls") ?? "")).toBe(sheet);
    expect(screen.getByRole("button", { name: "Close details" })).toHaveFocus();

    fireEvent.keyDown(sheet, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Canvas" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("draws the shared Suite mark in the wizard header", () => {
    renderFirstRun();
    expect(screen.getAllByTestId("suite-mark").length).toBeGreaterThan(0);
  });

  it("uses the install tiles and the real action as the theme preview", () => {
    renderFirstRun();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("heading", { name: "What this installs" })).toBeVisible();
    expect(screen.getByText("Preview")).toBeVisible();
    expect(screen.getByRole("button", { name: "Details for Canvas" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Install 2 apps" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Later" })).not.toBeInTheDocument();
  });

  it("keeps follow-the-system as a choice and sends it to the superapp", () => {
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
