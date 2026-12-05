import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { miniappMenuZones } from "./MiniappMenuSlots.js";
import { type SuperappTab, SuperappTabBar } from "./SuperappTabBar.js";

/**
 * The join between the superapp's one bar and the active miniapp's zones.
 *
 * `MiniappMenuSlots.test.tsx` covers the descriptors themselves. This file covers the thing
 * that makes the arrangement meaningful: the bar has exactly one strip, the miniapp's
 * takeover sits inside it, and the superapp reads nothing out of an id.
 */
const tabs: readonly SuperappTab[] = [{ id: "planner", title: "Planner", kind: "miniapp" }];

const onChoose = vi.fn();
const miniapp = miniappMenuZones(
  {
    format: "suite.menu-slots",
    title: "Autumn plan",
    navigation: [
      {
        kind: "menu",
        id: "planner.view",
        label: "View",
        items: [{ id: "planner.view.today", label: "Today", checked: true }],
      },
    ],
    actions: [{ id: "planner.export", label: "Export" }],
  },
  onChoose,
);

function renderBar(withMiniapp: boolean) {
  return render(
    <SuperappTabBar
      tabs={tabs}
      activeTabId="planner"
      mark={<span>Suite</span>}
      {...(withMiniapp ? { miniapp } : {})}
    />,
  );
}

describe("the superapp's one bar", () => {
  it("draws a single bar whether or not a miniapp published anything", () => {
    const { unmount } = renderBar(false);
    expect(document.querySelectorAll("header.app-bar")).toHaveLength(1);
    unmount();

    renderBar(true);
    expect(document.querySelectorAll("header.app-bar")).toHaveLength(1);
  });

  it("puts the miniapp's material in its own row under the superapp's", () => {
    renderBar(true);
    const header = screen.getByRole("banner");
    const miniappRow = screen.getByTestId("superapp-tab-bar-miniapp");
    expect(header).toContainElement(screen.getByRole("navigation", { name: "Open tabs" }));
    // The superapp's row keeps the tabs; the miniapp's context, takeover and actions get the
    // second, thinner row, so neither has to squeeze the other.
    expect(miniappRow).toContainElement(screen.getByRole("button", { name: "View" }));
    expect(miniappRow).toContainElement(screen.getByRole("button", { name: "Export" }));
    expect(header).not.toContainElement(screen.getByRole("button", { name: "View" }));
  });

  it("draws no miniapp row when the active surface published none", () => {
    renderBar(false);
    expect(screen.queryByTestId("superapp-tab-bar-miniapp")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  });

  it("passes a press out unchanged for the superapp to forward", () => {
    renderBar(true);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(onChoose).toHaveBeenCalledWith({ id: "planner.export" });
  });

  it("keeps the superapp's own zones whatever the miniapp publishes", () => {
    render(
      <SuperappTabBar
        tabs={tabs}
        activeTabId="planner"
        mark={<span>Suite</span>}
        sync={<span>Local only</span>}
        controls={<button type="button">Settings</button>}
        miniapp={miniapp}
      />,
    );
    const header = screen.getByRole("banner");
    // The miniapp cannot displace the marks at either end: that is the superapp's side of the
    // contract, and it is what keeps the window's own controls reachable.
    expect(header).toContainElement(screen.getByText("Suite"));
    expect(header).toContainElement(screen.getByText("Local only"));
    expect(header).toContainElement(screen.getByRole("button", { name: "Settings" }));
  });
});

describe("a miniapp row that does not fit", () => {
  const full = miniappMenuZones(
    {
      format: "suite.menu-slots",
      title: "Autumn plan",
      navigation: [
        {
          kind: "menu",
          id: "planner.view",
          label: "View",
          items: [{ id: "planner.view.today", label: "Today", checked: true }],
        },
        {
          kind: "buttons",
          id: "planner.history",
          items: [
            { id: "planner.undo", label: "Undo", glyph: "\u21b6" },
            { id: "planner.export", label: "Export" },
          ],
        },
      ],
      actions: [],
    },
    onChoose,
  );

  function renderFull() {
    onChoose.mockClear();
    return render(
      <SuperappTabBar tabs={tabs} activeTabId="planner" mark={<span>Suite</span>} miniapp={full} />,
    );
  }

  it("moves the controls after the first into a More controls menu", () => {
    renderFull();
    fireEvent.click(screen.getByRole("button", { name: "More controls" }));

    const menu = screen.getByRole("menu", { name: "More controls" });
    expect(within(menu).getByRole("menuitem", { name: /Undo/u })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /Export/u })).toBeInTheDocument();
    // The first control stays inline and is not duplicated in the fold.
    expect(within(menu).queryByRole("menuitem", { name: /Today/u })).not.toBeInTheDocument();
  });

  it("sends a folded press as the miniapp's own id", () => {
    renderFull();
    fireEvent.click(screen.getByRole("button", { name: "More controls" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Export/u }));

    expect(onChoose).toHaveBeenCalledWith({ id: "planner.export" });
  });

  it("keeps the first control inline, and Escape returns focus to the trigger", () => {
    renderFull();
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "More controls" }));
    fireEvent.keyDown(screen.getByRole("menu", { name: "More controls" }), { key: "Escape" });

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More controls" })).toHaveFocus();
  });

  it("reports the fold menu as a popover while it is up", () => {
    const onPopoverChange = vi.fn();
    render(
      <SuperappTabBar
        tabs={tabs}
        activeTabId="planner"
        mark={<span>Suite</span>}
        miniapp={full}
        onPopoverChange={onPopoverChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "More controls" }));
    expect(onPopoverChange).toHaveBeenLastCalledWith(true);

    fireEvent.keyDown(screen.getByRole("menu", { name: "More controls" }), { key: "Escape" });
    expect(onPopoverChange).toHaveBeenLastCalledWith(false);
  });

  it("describes the fold to a superapp overlay instead of drawing it in the page", () => {
    const onOverlay = vi.fn();
    render(
      <SuperappTabBar
        tabs={tabs}
        activeTabId="planner"
        mark={<span>Suite</span>}
        miniapp={full}
        onOverlay={onOverlay}
        overlayOpen={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "More controls" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onOverlay).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "miniapp-fold",
        trigger: "miniapp-fold",
        groups: [
          expect.objectContaining({
            key: "planner.history",
            rows: [
              expect.objectContaining({ action: { id: "planner.undo" } }),
              expect.objectContaining({ action: { id: "planner.export" } }),
            ],
          }),
        ],
      }),
    );
    expect(screen.getByRole("button", { name: "More controls" })).toHaveAttribute(
      "data-overlay-trigger",
      "miniapp-fold",
    );
  });

  it("opens on the checked choice when the folded rows contain one", () => {
    const choiceMiniapp = miniappMenuZones(
      {
        format: "suite.menu-slots",
        title: "Autumn plan",
        navigation: [
          {
            kind: "menu",
            id: "planner.view",
            label: "View",
            items: [{ id: "planner.view.today", label: "Today", checked: true }],
          },
          {
            kind: "tabs",
            id: "planner.open",
            label: "Open plans",
            items: [
              { id: "planner.plan.a", label: "Today", active: false },
              { id: "planner.plan.b", label: "This week", active: true },
            ],
          },
        ],
        actions: [],
      },
      onChoose,
    );

    render(
      <SuperappTabBar
        tabs={tabs}
        activeTabId="planner"
        mark={<span>Suite</span>}
        miniapp={choiceMiniapp}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More controls" }));

    // The first tab is unchecked; a comma-list query would have focused it.
    expect(screen.getByRole("menuitemradio", { name: /This week/u })).toHaveFocus();
  });
});
