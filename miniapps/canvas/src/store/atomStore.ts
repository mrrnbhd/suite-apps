import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

/**
 * The adapter that puts a view store on one atom.
 *
 * Canvas's view state used to be a zustand store per surface. The document is not here: it lives in
 * `useCanvasStore` and React reads its data through `WorkspaceSnapshotStore`. Everything this module
 * backs is what a surface is doing — a selection, a dialog, a notice, a reading position — so a reload
 * can drop it without touching the person's file.
 *
 * The shape is deliberate. One writable atom holds every field; the surface's own action bodies stay
 * as they were, written against a zustand-style `set`/`get`, but `set` writes the atom and `get` reads
 * it. Each module declares one module-level selector hook over `useAtomStoreState`, and
 * `getState()`/`setState(patch)` are the outside-React doors onto the same atom, which is what lets
 * several hundred existing selectors and tests keep their shape.
 *
 * `RegistryContext` ships a standalone registry as its default value, and that is the registry the
 * atom hooks use when no provider wraps them. Addressing that instance from `getState`/`setState` keeps
 * a bare render, a test and the app on one graph; a provider is unnecessary, and would have to supply
 * this same instance to stay consistent.
 */
const defaultRegistry = (
  RegistryContext as unknown as { readonly _currentValue: AtomRegistry.AtomRegistry }
)._currentValue;

export type AtomStoreSet<Values extends object, Actions extends object> = (
  patch: Partial<Values> | ((state: Values & Actions) => Partial<Values>),
) => void;

export type AtomStoreGet<Values extends object, Actions extends object> = () => Values & Actions;

export interface AtomStore<Values extends object, Actions extends object> {
  /** The one atom that holds this store's values. */
  readonly values: Atom.Writable<Values, Values>;
  /** The action functions, bound to the same atom for a component and for `getState`. */
  readonly actions: Actions;
  /** The values plus the actions: the object a selector sees and `getState` returns. */
  readonly state: Values & Actions;
  /** The same state outside React, for pointer handlers and boot helpers. */
  readonly getState: () => Values & Actions;
  /** Test and story seeding; merges one patch into the atom. */
  readonly setState: (patch: Partial<Values>) => void;
}

/** The doors onto the atom for code outside React; assign them onto the module's hook. */
export function storeDoors<Values extends object, Actions extends object>(
  store: AtomStore<Values, Actions>,
): Pick<AtomStore<Values, Actions>, "getState" | "setState"> {
  return { getState: store.getState, setState: store.setState };
}

/**
 * The one hook body every store shares.
 *
 * It reads the atom through the ambient registry, keeps the facade object in step with the value,
 * and hands the selector that same object — so `getState()` and a rendered component address one
 * graph. A store module wraps it in its own module-level selector hook.
 */
export function useAtomStoreState<Values extends object, Actions extends object>(
  store: AtomStore<Values, Actions>,
): Values & Actions {
  const valuesNow = useAtomValue(store.values);
  Object.assign(store.state, valuesNow);
  return store.state;
}

export function createAtomStore<Values extends object, Actions extends object>(
  initial: () => Values,
  createActions: (
    set: AtomStoreSet<Values, Actions>,
    get: AtomStoreGet<Values, Actions>,
  ) => Actions,
): AtomStore<Values, Actions> {
  const values = Atom.make<Values>(initial());
  const initialValues = defaultRegistry.get(values);

  // One facade object carries the values and the actions, the way a zustand state object does:
  // `getState()` and the selector hook address the same object, so a test that spies on an action
  // is spying on the function a component receives.
  const state = { ...initialValues } as Values & Actions;

  const getState = (): Values & Actions => state;

  const set: AtomStoreSet<Values, Actions> = (patch) => {
    const current = defaultRegistry.get(values);
    const next = typeof patch === "function" ? patch(getState()) : patch;
    const merged = { ...current, ...next };
    defaultRegistry.set(values, merged);
    Object.assign(state, merged);
  };

  const actions = createActions(set, getState);
  Object.assign(state, actions);

  return {
    values,
    actions,
    state,
    getState,
    setState: (patch) => set(patch),
  };
}
