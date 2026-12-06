import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { type ReactNode, useMemo } from "react";

import { type DateKey, todayKey } from "../../core/index.js";
import type { ViewId } from "../app/views";

/**
 * Planner's view state, one atom graph.
 *
 * The document is not here: `DocumentReplica` owns it and React reads snapshots through
 * `useWorkspaceSnapshot`. This store holds only what the surface is doing — which view, which
 * day, which task is open, a capture pulse and a toast — so a reload can drop it without
 * touching the person's file. Components read an atom and write an action; React state is for
 * draft text in a field, never for a second copy of a record.
 */
export type UiValues = {
  readonly view: ViewId;
  readonly selectedDate: DateKey;
  readonly selectedTaskId: string | null;
  /** Bumped to ask the capture field to take focus, without owning the field's text. */
  readonly captureSignal: number;
  readonly notice: string | null;
};

export type UiState = UiValues & {
  readonly setView: (view: ViewId) => void;
  readonly setSelectedDate: (date: DateKey) => void;
  readonly selectTask: (id: string | null) => void;
  readonly focusCapture: () => void;
  readonly setNotice: (notice: string | null) => void;
};

const initialValues = (): UiValues => ({
  view: "today",
  selectedDate: todayKey(),
  selectedTaskId: null,
  captureSignal: 0,
  notice: null,
});

/** The one writable value atom: every field is read from it and every action writes it. */
export const uiValues = Atom.make<UiValues>(initialValues());

export const setViewAtom = Atom.fnSync((view: ViewId, get) => {
  get.set(uiValues, { ...get(uiValues), view });
});

export const setSelectedDateAtom = Atom.fnSync((selectedDate: DateKey, get) => {
  get.set(uiValues, { ...get(uiValues), selectedDate });
});

export const selectTaskAtom = Atom.fnSync((selectedTaskId: string | null, get) => {
  get.set(uiValues, { ...get(uiValues), selectedTaskId });
});

export const focusCaptureAtom = Atom.fnSync((_: void, get) => {
  const current = get(uiValues);
  get.set(uiValues, { ...current, captureSignal: current.captureSignal + 1 });
});

export const setNoticeAtom = Atom.fnSync((notice: string | null, get) => {
  get.set(uiValues, { ...get(uiValues), notice });
});

export const uiActions = {
  setView: setViewAtom,
  setSelectedDate: setSelectedDateAtom,
  selectTask: selectTaskAtom,
  focusCapture: focusCaptureAtom,
  setNotice: setNoticeAtom,
} as const;

/**
 * The action functions built from hook-bound setters, for a component.
 *
 * The object is memoised on the hooks' own identity: Effect hands back a stable
 * setter per atom, so a component that lists the actions in a dependency array
 * (`App` does, for its bridge subscription) does not see a new function each
 * render. Returning a fresh object here made that effect re-run on every render,
 * and a resolved deep-link launch re-applied itself until the bridge had
 * registered the same handler hundreds of times.
 */
export function useUiActions(): Omit<UiState, keyof UiValues> {
  const setView = useAtomSet(setViewAtom);
  const setSelectedDate = useAtomSet(setSelectedDateAtom);
  const selectTask = useAtomSet(selectTaskAtom);
  const focusCapture = useAtomSet(focusCaptureAtom);
  const setNotice = useAtomSet(setNoticeAtom);

  return useMemo(
    () => ({
      setView: (view: ViewId) => setView(view),
      setSelectedDate: (date: DateKey) => setSelectedDate(date),
      selectTask: (id: string | null) => selectTask(id),
      focusCapture: () => focusCapture(undefined),
      setNotice: (notice: string | null) => setNotice(notice),
    }),
    [setView, setSelectedDate, selectTask, focusCapture, setNotice],
  );
}

/** The selector hook the renderer already used, now over one atom graph. */
function useUiStoreHook<T>(selector: (state: UiState) => T): T {
  const values = useAtomValue(uiValues);
  const actions = useUiActions();
  return selector({ ...values, ...actions });
}

// `RegistryContext` ships a standalone registry as its default value, and that is the registry
// atom hooks use when no provider wraps them. Keeping the same instance here lets the bootstrap
// helpers and `useUiStore.getState()` address the graph a bare render sees.
const defaultRegistry = (
  RegistryContext as unknown as { readonly _currentValue: AtomRegistry.AtomRegistry }
)._currentValue;

function actionsFromRegistry(): Omit<UiState, keyof UiValues> {
  const set = <A,>(atom: Atom.Writable<unknown, A>, value: A): void => {
    defaultRegistry.set(atom, value);
  };
  return {
    setView: (view) => set(setViewAtom, view),
    setSelectedDate: (date) => set(setSelectedDateAtom, date),
    selectTask: (id) => set(selectTaskAtom, id),
    focusCapture: () => set(focusCaptureAtom, undefined),
    setNotice: (notice) => set(setNoticeAtom, notice),
  };
}

type UiStore = typeof useUiStoreHook & {
  getState: () => UiState;
  setState: (patch: Partial<UiValues>) => void;
};

export const useUiStore: UiStore = Object.assign(useUiStoreHook, {
  getState: (): UiState => ({
    ...defaultRegistry.get(uiValues),
    ...actionsFromRegistry(),
  }),
  setState: (patch: Partial<UiValues>): void => {
    defaultRegistry.set(uiValues, {
      ...defaultRegistry.get(uiValues),
      ...patch,
    });
  },
});

/** A provider for the app and for stories; tests may rely on the default registry. */
export function UiAtomsProvider({ children }: { readonly children: ReactNode }) {
  return <RegistryContext.Provider value={defaultRegistry}>{children}</RegistryContext.Provider>;
}
