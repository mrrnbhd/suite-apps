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
 * The atom is `keepAlive`: the registry behind `RegistryContext` is created with `defaultIdleTTL: 400`,
 * so an atom with no subscriber is collected four hundred milliseconds after its last one unmounts and
 * its next read starts again from the initial value. View state must outlive a closed dialog or a
 * route change — zustand did — so the node is never evicted.
 *
 * `getState` reads the registry, not the facade object, which is the source of truth: the facade exists
 * only so a selector sees one stable object (and so a test can spy on an action). A write from an
 * event handler, a boot helper or another component is visible to `getState` immediately, whether or
 * not a render has happened since.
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
  /** The one atom that holds this store's values. Kept alive, so it outlives its subscribers. */
  readonly values: Atom.Writable<Values, Values>;
  /** The action functions, bound to the same atom for a component and for `getState`. */
  readonly actions: Actions;
  /** The values plus the actions: the object a selector sees. */
  readonly state: Values & Actions;
  /** The live state from the registry, for code outside React and for actions reading a patch. */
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
  // The facade is identity for the selector only; the registry stays the source of truth.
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
  // `keepAlive` is a copy: the live node is this atom and nothing reads the un-copied one.
  const values = Atom.make<Values>(initial()).pipe(Atom.keepAlive);
  const initialValues = defaultRegistry.get(values);

  // One facade object carries the values and the actions, the way a zustand state object does:
  // a selector always receives the same object, so a test that spies on an action is spying on the
  // function a component receives. It is a view of the atom, never the record: `getState` reads the
  // registry, so a write outside React is visible before the next render syncs the facade.
  const state = { ...initialValues } as Values & Actions;

  const getState = (): Values & Actions => {
    // The registry is the source of truth, and the facade is refreshed from it before it is handed
    // out: a write from an event handler or a boot helper is visible here before any render.
    Object.assign(state, defaultRegistry.get(values));
    return state;
  };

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
