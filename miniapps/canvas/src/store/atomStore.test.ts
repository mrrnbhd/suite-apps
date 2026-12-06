import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createAtomStore, useAtomStoreState } from "./atomStore";

/**
 * The adapter's atom has to outlive its subscribers.
 *
 * `RegistryContext` builds its default registry with `defaultIdleTTL: 400`, so an atom that is not
 * `keepAlive` is collected four hundred milliseconds after the last component unmounts and its next
 * read starts again from the initial value. A selection, a dialog flag or a reading position must not
 * be lost because the dialog closed for a moment, which is what zustand did before this adapter.
 */
const IDLE_WAIT_MS = 700;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ModeValues = { readonly mode: "all" | "fan" };
type ModeActions = { readonly pick: (mode: ModeValues["mode"]) => void };

function makeStore() {
  return createAtomStore<ModeValues, ModeActions>(
    () => ({ mode: "all" }),
    (set) => ({ pick: (mode) => set({ mode }) }),
  );
}

describe("createAtomStore", () => {
  afterEach(cleanup);

  it("should keep a written value past the registry's idle TTL with no subscriber", async () => {
    const store = makeStore();

    store.setState({ mode: "fan" });

    await sleep(IDLE_WAIT_MS);

    expect(store.getState().mode).toBe("fan");

    // A component mounting after the idle window reads the same value, not the initial one.
    const { result } = renderHook(() => useAtomStoreState(store));
    expect(result.current.mode).toBe("fan");
  });

  it("should expose a write made outside React before the next render", () => {
    const store = makeStore();
    const { result } = renderHook(() => useAtomStoreState(store));

    expect(result.current.mode).toBe("all");

    // A boot helper or an event handler, not a component: no render has happened yet.
    store.setState({ mode: "fan" });

    expect(store.getState().mode).toBe("fan");
  });

  it("should dispatch through an action and see it from getState at once", () => {
    const store = makeStore();

    act(() => store.getState().pick("fan"));

    expect(store.getState().mode).toBe("fan");
  });
});
