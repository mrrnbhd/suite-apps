import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A `matchMedia` that answers the two viewport queries for one fixed width. */
function stubViewport(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const minimum = Number(query.match(/min-width:\s*(\d+)px/u)?.[1] ?? 0);
    return {
      matches: width >= minimum,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  });
}

const links = <a href="#accounts">Accounts</a>;

describe("AppShell", () => {
  it("renders the title as the page heading", () => {
    render(<AppShell title="Household">Content</AppShell>);
    expect(screen.getByRole("heading", { level: 1, name: "Household" })).toBeInTheDocument();
  });

  it("takes a leading control and trailing actions as nodes", () => {
    render(
      <AppShell
        title="Household"
        leading={<button type="button">Back</button>}
        actions={<button type="button">New account</button>}
      >
        Content
      </AppShell>,
    );
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New account" })).toBeInTheDocument();
  });

  it("renders the content in the main region", () => {
    render(
      <AppShell title="Household">
        <p>Miniapp content</p>
      </AppShell>,
    );
    expect(screen.getByRole("main")).toHaveTextContent("Miniapp content");
  });

  it("names the navigation landmark, with a default", () => {
    render(
      <AppShell title="Household" navigation={<a href="#accounts">Accounts</a>}>
        Content
      </AppShell>,
    );
    const nav = screen.getByRole("navigation", { name: "Navigation" });
    expect(nav).toHaveTextContent("Accounts");
    expect(screen.getByRole("link", { name: "Accounts" })).toBeInTheDocument();
  });

  it("lets a caller name the navigation", () => {
    render(
      <AppShell title="Household" navigationLabel="Sections" navigation={<span>Sections</span>}>
        Content
      </AppShell>,
    );
    expect(screen.getByRole("navigation", { name: "Sections" })).toBeInTheDocument();
  });

  it("omits the navigation landmark when there is no navigation slot", () => {
    render(<AppShell title="Household">Content</AppShell>);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("marks the frame when it has navigation", () => {
    const { container, rerender } = render(<AppShell title="Household">Content</AppShell>);
    expect(container.firstElementChild).not.toHaveAttribute("data-has-navigation");

    rerender(
      <AppShell title="Household" navigation={<span>Accounts</span>}>
        Content
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-has-navigation", "true");
  });

  it("keeps a caller's class alongside its own", () => {
    const { container } = render(
      <AppShell title="Household" className="min-h-screen">
        Content
      </AppShell>,
    );
    expect(container.firstElementChild?.className).toContain("min-h-screen");
  });

  it("takes a caller's bar in place of the default title header", () => {
    render(
      <AppShell
        header={
          <header aria-label="Menu bar">
            <span>Suite Planner</span>
          </header>
        }
      >
        Content
      </AppShell>,
    );

    expect(screen.getByRole("banner", { name: "Menu bar" })).toHaveTextContent("Suite Planner");
    // The caller's bar owns the heading order; the shell adds no page heading of its own.
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("marks the frame when a caller supplies its own bar", () => {
    const { container } = render(
      <AppShell header={<header aria-label="Menu bar">Bar</header>}>Content</AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-has-header", "custom");
  });

  it("lets a caller paint the navigation landmark", () => {
    render(
      <AppShell
        title="Household"
        navigation={<span>Accounts</span>}
        navigationClassName="bg-[var(--surface)]"
      >
        Content
      </AppShell>,
    );
    expect(screen.getByRole("navigation", { name: "Navigation" })).toHaveClass(
      "bg-[var(--surface)]",
    );
  });

  it("shows the navigation inline in an explicit stacked mode", () => {
    const { container } = render(
      <AppShell title="Household" navigation={links} navigationMode="stacked">
        Content
      </AppShell>,
    );
    expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("data-navigation-mode", "stacked");
    expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
  });

  it("shows the navigation inline in an explicit rail mode", () => {
    const { container } = render(
      <AppShell title="Household" navigation={links} navigationMode="rail">
        Content
      </AppShell>,
    );
    expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("data-navigation-mode", "rail");
  });

  it("hides the rail behind a real drawer and returns focus to the trigger", async () => {
    render(
      <AppShell title="Household" navigation={links} navigationMode="drawer">
        Content
      </AppShell>,
    );

    // Not a visually hidden rail: the landmark does not exist until the drawer opens.
    expect(screen.queryByRole("navigation")).toBeNull();

    const trigger = screen.getByRole("button", { name: "Open navigation" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Navigation" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("navigation", { name: "Navigation" })).toHaveTextContent("Accounts");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // The focus scope restores from a zero-delay task.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(trigger).toHaveFocus();
  });

  it("closes the drawer from its close control", () => {
    render(
      <AppShell title="Household" navigation={links} navigationMode="drawer">
        Content
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reports drawer changes to a caller that wants to observe them", () => {
    const onChange = vi.fn();
    render(
      <AppShell
        title="Household"
        navigation={links}
        navigationMode="drawer"
        onNavigationOpenChange={onChange}
      >
        Content
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("auto is a rail at desktop", () => {
    stubViewport(1440);
    const { container } = render(
      <AppShell title="Household" navigation={links}>
        Content
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-navigation-mode", "rail");
    expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
  });

  it("auto is a drawer at tablet", () => {
    stubViewport(1024);
    const { container } = render(
      <AppShell title="Household" navigation={links}>
        Content
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-navigation-mode", "drawer");
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("button", { name: "Open navigation" })).toBeInTheDocument();
  });

  it("auto is stacked at phone", () => {
    stubViewport(390);
    const { container } = render(
      <AppShell title="Household" navigation={links}>
        Content
      </AppShell>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-navigation-mode", "stacked");
    expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
  });

  it("auto is stacked with a caller bar on a phone, with the trigger in its own strip", () => {
    stubViewport(390);
    render(
      <AppShell
        header={
          <header aria-label="Menu bar">
            <span>Suite Planner</span>
          </header>
        }
        navigation={links}
      >
        Content
      </AppShell>,
    );
    expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
  });

  it("puts the drawer trigger below a caller-owned bar at tablet", () => {
    stubViewport(1024);
    render(
      <AppShell
        header={
          <header aria-label="Menu bar">
            <span>Suite Planner</span>
          </header>
        }
        navigation={links}
      >
        Content
      </AppShell>,
    );
    expect(screen.getByRole("banner", { name: "Menu bar" })).toHaveTextContent("Suite Planner");
    expect(screen.getByRole("button", { name: "Open navigation" })).toBeInTheDocument();
  });

  it("leaves the trigger to a caller-owned bar when the strip is off", () => {
    stubViewport(1024);
    render(
      <AppShell
        header={
          <header aria-label="Menu bar">
            <span>Suite Planner</span>
          </header>
        }
        navigation={links}
        navigationOpen
        navigationTriggerPlacement="none"
      >
        Content
      </AppShell>,
    );
    expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
    // The controlled drawer still renders; the caller's own bar owns the control that opens it.
    expect(screen.getByRole("dialog", { name: "Navigation" })).toBeInTheDocument();
  });
});
