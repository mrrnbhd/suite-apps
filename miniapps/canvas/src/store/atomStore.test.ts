import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createAtomStore, useAtomStoreState, useStoreSelector } from "./atomStore";

/**
 * The adapter has to restore the characteristics zustand had for the stores this replaced.
 *
 * `RegistryContext` builds its default registry with `defaultIdleTTL: 400`, so an atom that is not
 * `keepAlive` is collected four hundred milliseconds after the last component unmounts and its next
 * read starts again from the initial value. A selection, a dialog flag or a reading position must not
 * be lost because the dialog closed for a moment.
 *
 * It also has to keep zustand's two performance habits: a set that changes nothing writes nothing, and
 * a component that selects one field does not re-render when another field changes.
 */
const IDLE_WAIT_MS = 700;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ModeValues = { readonly mode: "all" | "fan"; readonly note: string };
type ModeActions = {
  readonly pick: (mode: ModeValues["mode"]) => void;
  readonly setNote: (note: string) => void;
};

function makeStore() {
  return createAtomStore<ModeValues, ModeActions>(
    () => ({ mode: "all", note: "" }),
    (set) => ({
      pick: (mode) => set({ mode }),
      setNote: (note) => set({ note }),
    }),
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

  it("should not write or re-render when a set changes nothing", () => {
    const store = makeStore();
    // A whole-record reader is the strictest case: any write, even to the same value, hands it a new
    // object and re-renders. zustand returned the current state from such a set and wrote nothing.
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useAtomStoreState(store);
    });
    const rendersBefore = renders;
    const stateBefore = result.current;

    act(() => store.getState().pick("all"));

    expect(result.current.mode).toBe("all");
    expect(renders).toBe(rendersBefore);
    // The record is untouched, so the facade for it is the same object too.
    expect(store.getState()).toBe(stateBefore);
  });

  it("should re-render only a selector whose field changed", () => {
    const store = makeStore();
    const modeRenders = { count: 0 };
    const noteRenders = { count: 0 };

    renderHook(() => {
      modeRenders.count += 1;
      return useStoreSelector(store, (state) => state.mode);
    });
    renderHook(() => {
      noteRenders.count += 1;
      return useStoreSelector(store, (state) => state.note);
    });
    const modeBefore = modeRenders.count;
    const noteBefore = noteRenders.count;

    act(() => store.getState().setNote("written"));

    expect(modeRenders.count).toBe(modeBefore);
    expect(noteRenders.count).toBeGreaterThan(noteBefore);
  });
});
