// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { routeOverlayClose } from "./overlayDispatch.js";

/**
 * The overlay closes before its action runs.
 *
 * The trigger lives in the chrome page and the action may move focus again (a new tab),
 * so the host focuses the control the descriptor named first. This test sets a real
 * focused element, then asserts it still owns focus at the instant the action runs.
 */
describe("the overlay close route", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("returns focus to the trigger before it runs the chosen action", () => {
    const trigger = document.createElement("button");
    trigger.dataset.overlayTrigger = "new-tab";
    document.body.append(trigger);

    const order: string[] = [];
    routeOverlayClose(
      { trigger: "new-tab", action: { type: "activate-tab", tabId: "canvas" } },
      (name) => {
        const target = document.querySelector<HTMLElement>(`[data-overlay-trigger="${name}"]`);
        target?.focus();
        order.push(`focus:${name}`);
      },
      (action) => {
        expect(document.activeElement).toBe(trigger);
        order.push(`action:${action.type}`);
      },
    );

    expect(order).toEqual(["focus:new-tab", "action:activate-tab"]);
  });

  it("does not run an action when the overlay was dismissed", () => {
    const order: string[] = [];
    routeOverlayClose(
      { trigger: "tab-switch", action: null },
      (name) => order.push(`focus:${name}`),
      (action) => order.push(`action:${action.type}`),
    );

    expect(order).toEqual(["focus:tab-switch"]);
  });
});
