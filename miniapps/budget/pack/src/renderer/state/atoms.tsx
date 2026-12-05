import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import type { ReactNode } from "react";

import { type MonthKey, monthKeyOfDate } from "../../core/index.js";

export type View = "plan" | "accounts" | "reports" | "rules" | "schedules" | "payees";

type Notice = {
  message: string;
  tone: "info" | "error";
};

export type UiValues = {
  view: View;
  month: MonthKey;
  selectedAccountId: string | null;
  selectedTransactionId: string | null;
  notice: Notice | null;
  paletteOpen: boolean;
  newTransactionOpen: boolean;
  reconcileOpen: boolean;
  importOpen: boolean;
  newBudgetOpen: boolean;
  accountDialogOpen: boolean;
  editingAccountId: string | null;
  targetCategoryId: string | null;
  moveMoneyOpen: boolean;
};

export type UiState = UiValues & {
  setView: (view: View) => void;
  setMonth: (month: MonthKey) => void;
  selectAccount: (id: string | null) => void;
  selectTransaction: (id: string | null) => void;
  setNotice: (message: string, tone?: Notice["tone"]) => void;
  clearNotice: () => void;
  setPaletteOpen: (open: boolean) => void;
  setNewTransactionOpen: (open: boolean) => void;
  setReconcileOpen: (open: boolean) => void;
  setImportOpen: (open: boolean) => void;
  setNewBudgetOpen: (open: boolean) => void;
  setAccountDialog: (open: boolean, id?: string | null) => void;
  setTargetCategory: (id: string | null) => void;
  setMoveMoneyOpen: (open: boolean) => void;
  resetForBudget: () => void;
};

const initialValues = (): UiValues => ({
  view: "plan",
  month: monthKeyOfDate(new Date()),
  selectedAccountId: null,
  selectedTransactionId: null,
  notice: null,
  paletteOpen: false,
  newTransactionOpen: false,
  reconcileOpen: false,
  importOpen: false,
  newBudgetOpen: false,
  accountDialogOpen: false,
  editingAccountId: null,
  targetCategoryId: null,
  moveMoneyOpen: false,
});

/** The one writable value atom: every field is read from it and every action writes it. */
export const uiValues = Atom.make<UiValues>(initialValues());

export const setViewAtom = Atom.fnSync((view: View, get) => {
  get.set(uiValues, { ...get(uiValues), view });
});

export const setMonthAtom = Atom.fnSync((month: MonthKey, get) => {
  get.set(uiValues, { ...get(uiValues), month });
});

export const selectAccountAtom = Atom.fnSync((selectedAccountId: string | null, get) => {
  get.set(uiValues, { ...get(uiValues), selectedAccountId, view: "accounts" });
});

export const selectTransactionAtom = Atom.fnSync((selectedTransactionId: string | null, get) => {
  get.set(uiValues, { ...get(uiValues), selectedTransactionId });
});

export const setNoticeAtom = Atom.fnSync(
  (arg: { message: string; tone?: Notice["tone"] }, get) => {
    get.set(uiValues, {
      ...get(uiValues),
      notice: { message: arg.message, tone: arg.tone ?? "info" },
    });
  },
);

export const clearNoticeAtom = Atom.fnSync((_: void, get) => {
  get.set(uiValues, { ...get(uiValues), notice: null });
});

const boolSetter = (field: keyof UiValues) =>
  Atom.fnSync((value: boolean, get) => {
    get.set(uiValues, { ...get(uiValues), [field]: value });
  });

export const setPaletteOpenAtom = boolSetter("paletteOpen");
export const setNewTransactionOpenAtom = boolSetter("newTransactionOpen");
export const setReconcileOpenAtom = boolSetter("reconcileOpen");
export const setImportOpenAtom = boolSetter("importOpen");
export const setNewBudgetOpenAtom = boolSetter("newBudgetOpen");
export const setMoveMoneyOpenAtom = boolSetter("moveMoneyOpen");

export const setAccountDialogAtom = Atom.fnSync(
  (arg: { open: boolean; id?: string | null }, get) => {
    get.set(uiValues, {
      ...get(uiValues),
      accountDialogOpen: arg.open,
      editingAccountId: arg.id ?? null,
    });
  },
);

export const setTargetCategoryAtom = Atom.fnSync((targetCategoryId: string | null, get) => {
  get.set(uiValues, { ...get(uiValues), targetCategoryId });
});

export const resetForBudgetAtom = Atom.fnSync((_: void, get) => {
  get.set(uiValues, initialValues());
});

export const uiActions = {
  setView: setViewAtom,
  setMonth: setMonthAtom,
  selectAccount: selectAccountAtom,
  selectTransaction: selectTransactionAtom,
  setNotice: setNoticeAtom,
  clearNotice: clearNoticeAtom,
  setPaletteOpen: setPaletteOpenAtom,
  setNewTransactionOpen: setNewTransactionOpenAtom,
  setReconcileOpen: setReconcileOpenAtom,
  setImportOpen: setImportOpenAtom,
  setNewBudgetOpen: setNewBudgetOpenAtom,
  setAccountDialog: setAccountDialogAtom,
  setTargetCategory: setTargetCategoryAtom,
  setMoveMoneyOpen: setMoveMoneyOpenAtom,
  resetForBudget: resetForBudgetAtom,
} as const;

/** The action functions built from hook-bound setters, for a component. */
export function useUiActions(): Omit<UiState, keyof UiValues> {
  const setView = useAtomSet(setViewAtom);
  const setMonth = useAtomSet(setMonthAtom);
  const selectAccount = useAtomSet(selectAccountAtom);
  const selectTransaction = useAtomSet(selectTransactionAtom);
  const setNotice = useAtomSet(setNoticeAtom);
  const clearNotice = useAtomSet(clearNoticeAtom);
  const setPaletteOpen = useAtomSet(setPaletteOpenAtom);
  const setNewTransactionOpen = useAtomSet(setNewTransactionOpenAtom);
  const setReconcileOpen = useAtomSet(setReconcileOpenAtom);
  const setImportOpen = useAtomSet(setImportOpenAtom);
  const setNewBudgetOpen = useAtomSet(setNewBudgetOpenAtom);
  const setAccountDialog = useAtomSet(setAccountDialogAtom);
  const setTargetCategory = useAtomSet(setTargetCategoryAtom);
  const setMoveMoneyOpen = useAtomSet(setMoveMoneyOpenAtom);
  const resetForBudget = useAtomSet(resetForBudgetAtom);

  return {
    setView: (view) => setView(view),
    setMonth: (month) => setMonth(month),
    selectAccount: (id) => selectAccount(id),
    selectTransaction: (id) => selectTransaction(id),
    setNotice: (message, tone) => setNotice({ message, ...(tone === undefined ? {} : { tone }) }),
    clearNotice: () => clearNotice(undefined),
    setPaletteOpen: (open) => setPaletteOpen(open),
    setNewTransactionOpen: (open) => setNewTransactionOpen(open),
    setReconcileOpen: (open) => setReconcileOpen(open),
    setImportOpen: (open) => setImportOpen(open),
    setNewBudgetOpen: (open) => setNewBudgetOpen(open),
    setAccountDialog: (open, id) => setAccountDialog({ open, ...(id === undefined ? {} : { id }) }),
    setTargetCategory: (id) => setTargetCategory(id),
    setMoveMoneyOpen: (open) => setMoveMoneyOpen(open),
    resetForBudget: () => resetForBudget(undefined),
  };
}

/**
 * The selector hook the renderer already used, now over one atom graph.
 *
 * Reading subscribes through `useAtomValue`; the actions are hook-bound setters, so a
 * component dispatches an atom write instead of keeping view state in React.
 */
function useUiStoreHook<T>(selector: (state: UiState) => T): T {
  const values = useAtomValue(uiValues);
  const actions = useUiActions();
  return selector({ ...values, ...actions });
}

/**
 * Test and bootstrap access to the same atom graph.
 *
 * `RegistryContext`'s default registry is what hooks use when no provider wraps them, so
 * these helpers read and write the same state a bare render sees. A story or app that adds
 * `RegistryProvider` gets a fresh registry and should use its atoms directly.
 */
// `RegistryContext` ships a standalone registry as its default value, and that is the
// registry atom hooks use when no provider wraps them. Keeping the same instance here lets
// the bootstrap helpers and `useUiStore.getState()` address the graph a bare render sees.
const defaultRegistry = (
  RegistryContext as unknown as { readonly _currentValue: AtomRegistry.AtomRegistry }
)._currentValue;

function actionsFromRegistry(): Omit<UiState, keyof UiValues> {
  const set = <A,>(atom: Atom.Writable<unknown, A>, value: A): void => {
    defaultRegistry.set(atom, value);
  };
  return {
    setView: (view) => set(setViewAtom, view),
    setMonth: (month) => set(setMonthAtom, month),
    selectAccount: (id) => set(selectAccountAtom, id),
    selectTransaction: (id) => set(selectTransactionAtom, id),
    setNotice: (message, tone) =>
      set(setNoticeAtom, { message, ...(tone === undefined ? {} : { tone }) }),
    clearNotice: () => set(clearNoticeAtom, undefined),
    setPaletteOpen: (open) => set(setPaletteOpenAtom, open),
    setNewTransactionOpen: (open) => set(setNewTransactionOpenAtom, open),
    setReconcileOpen: (open) => set(setReconcileOpenAtom, open),
    setImportOpen: (open) => set(setImportOpenAtom, open),
    setNewBudgetOpen: (open) => set(setNewBudgetOpenAtom, open),
    setAccountDialog: (open, id) => set(setAccountDialogAtom, { open, ...(id === undefined ? {} : { id }) }),
    setTargetCategory: (id) => set(setTargetCategoryAtom, id),
    setMoveMoneyOpen: (open) => set(setMoveMoneyOpenAtom, open),
    resetForBudget: () => set(resetForBudgetAtom, undefined),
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
