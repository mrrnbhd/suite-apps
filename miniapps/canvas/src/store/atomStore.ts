import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { createElement, type ReactNode } from "react";

/**
 * The adapter that puts a view store on one atom.
 *
 * Canvas's view state used to be a zustand store per surface. The document is not here: it lives in
 * `useCanvasStore` and React reads its data through `WorkspaceSnapshotStore`. Everything this module
 * backs is what a surface is doing — a selection, a dialog, a notice, a reading position — so a reload
 * can drop it without touching the person's file.
 *
 * The shape: one writable atom holds every field; the surface's own action bodies stay as they were,
 * written against a zustand-style `set`/`get`, but `set` writes the atom and `get` reads it. Each
 * module declares one module-level selector hook over `useStoreSelector`, which passes the selector
 * into the subscription, so a component subscribes to its chosen fields rather than the whole record.
 * `getState()`/`setState(patch)` are the outside-React doors onto the same atom.
 *
 * The atom is `keepAlive`: the registry behind `RegistryContext` is created with `defaultIdleTTL: 400`,
 * so an atom with no subscriber is collected four hundred milliseconds after its last one unmounts and
 * its next read starts again from the initial value. View state must outlive a closed dialog or a
 * route change — zustand did — so the node is never evicted.
 *
 * A selector sees a *facade*: the current values plus the action functions, one object per atom value,
 * so `getState()` and a render address the same object and a test can spy on an action. The facade is
 * built from the registry value and cached by its identity; it is never mutated during render, so a
 * discarded concurrent render cannot change what a later `getState()` returns.
 */
const defaultRegistry = (
  RegistryContext as unknown as { readonly _currentValue: AtomRegistry.AtomRegistry }
)._currentValue;

/**
 * Supplies the registry the store atoms and `getState` already address.
 *
 * `RegistryContext` ships this same instance as its default value, so a bare render works without the
 * provider; mounting it anyway is what makes the pattern enforced — a wrapper that supplied a second
 * registry would split the render path from `getState`, and this provider cannot.
 */
export function CanvasAtomsProvider({ children }: { readonly children: ReactNode }) {
  return createElement(RegistryContext.Provider, { value: defaultRegistry }, children);
}

export type AtomStoreSet<Values extends object, Actions extends object> = (
  patch: Partial<Values> | ((state: Values & Actions) => Partial<Values>),
) => void;

export type AtomStoreGet<Values extends object, Actions extends object> = () => Values & Actions;

export interface AtomStore<Values extends object, Actions extends object> {
  /** The one atom that holds this store's values. Kept alive, so it outlives its subscribers. */
  readonly values: Atom.Writable<Values, Values>;
  /** The action functions, bound to the same atom for a component and for `getState`. */
  readonly actions: Actions;
  /** The values plus the actions for one atom value, cached by that value's identity. */
  readonly stateOf: (values: Values) => Values & Actions;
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
 * Subscribes through the selector, so a write to a field the selector ignores does not re-render.
 *
 * The selector receives the value-plus-actions facade for the atom's current value; `useAtomValue`'s
 * selector form compares the selected result with `Object.is`, which is what narrows the update.
 */
export function useStoreSelector<Values extends object, Actions extends object, T>(
  store: AtomStore<Values, Actions>,
  selector: (state: Values & Actions) => T,
): T {
  return useAtomValue(store.values, (values) => selector(store.stateOf(values)));
}

/** The whole facade for the atom's current value; a component that truly reads everything. */
export function useAtomStoreState<Values extends object, Actions extends object>(
  store: AtomStore<Values, Actions>,
): Values & Actions {
  return useAtomValue(store.values, store.stateOf);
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

  // One facade per atom value. A selector always sees a stable object for a stable value, which is
  // what lets a test spy on an action and what keeps `getState()` and the render path on one object.
  // Nothing mutates a facade after it is built, so a render that never commits cannot change state.
  let cachedValues: Values | undefined;
  let cachedFacade: (Values & Actions) | undefined;

  let actions: Actions;

  const stateOf = (next: Values): Values & Actions => {
    if (cachedFacade === undefined || !Object.is(cachedValues, next)) {
      cachedValues = next;
      cachedFacade = { ...next, ...actions };
    }
    return cachedFacade;
  };

  const getState = (): Values & Actions => stateOf(defaultRegistry.get(values));

  const set: AtomStoreSet<Values, Actions> = (patch) => {
    const current = defaultRegistry.get(values);
    const next = typeof patch === "function" ? patch(getState()) : patch;
    if (unchanged(current, next)) return;
    const merged = { ...current, ...next };
    defaultRegistry.set(values, merged);
    stateOf(merged);
  };

  actions = createActions(set, getState);

  return {
    values,
    actions,
    stateOf,
    getState,
    setState: (patch) => set(patch),
  };
}

/**
 * Whether a patch would leave the record exactly as it is.
 *
 * zustand returned the current state from a no-op set and wrote nothing; an atom write always
 * notifies. `setDragFollow` runs per pointer frame and `recordBoardViewport` on every camera move, so
 * a patch whose keys all already hold their value (`Object.is`, so a copied array or object still
 * counts as a change) must not become a write and a re-render.
 */
function unchanged<Values extends object>(current: Values, patch: Partial<Values>): boolean {
  for (const key of Object.keys(patch) as (keyof Values)[]) {
    if (!Object.is(current[key], patch[key])) return false;
  }
  return true;
}
