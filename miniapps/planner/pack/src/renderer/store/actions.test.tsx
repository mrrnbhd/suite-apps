import { render } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { describe, expect, it } from "vitest";

import type { UiState } from "./uiStore";
import { UiAtomsProvider, useUiStore } from "./uiStore";

/**
 * The action functions a component sees are stable across renders.
 *
 * `App` lists its actions in the dependency array of the effect that subscribes
 * to the superapp bridge. A fresh action object per render made that effect tear
 * down and re-register on every render, and a resolved deep-link launch
 * re-applied itself until the same handlers were registered hundreds of times.
 * The assertion is on identity, which is exactly what a dependency array reads.
 */
describe("useUiStore actions", () => {
  it("hands a component the same action functions on every render", () => {
    const rendered: UiState[] = [];

    function Probe(): ReactNode {
      const state = useUiStore((value) => value);
      useEffect(() => {
        rendered.push(state);
      });
      return null;
    }

    const { rerender } = render(
      <UiAtomsProvider>
        <Probe />
      </UiAtomsProvider>,
    );
    // A write through the graph, then a second render: the values change but the
    // actions must not.
    useUiStore.setState({ notice: "first" });
    rerender(
      <UiAtomsProvider>
        <Probe />
      </UiAtomsProvider>,
    );

    expect(rendered.length).toBeGreaterThan(1);
    const first = rendered[0];
    if (first === undefined) throw new Error("the probe never rendered");

    for (const state of rendered.slice(1)) {
      expect(state.setView).toBe(first.setView);
      expect(state.setSelectedDate).toBe(first.setSelectedDate);
      expect(state.selectTask).toBe(first.selectTask);
      expect(state.focusCapture).toBe(first.focusCapture);
      expect(state.setNotice).toBe(first.setNotice);
    }
  });
});
