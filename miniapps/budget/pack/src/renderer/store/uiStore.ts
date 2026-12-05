import { type MonthKey, monthKeyOfDate } from "../../core/index.js";
import { useSyncExternalStore } from "react";

export type View = "plan" | "accounts" | "reports" | "rules" | "schedules" | "payees";

type Notice = {
  message: string;
  tone: "info" | "error";
};

type UiState = {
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

/**
 * Budget's view state, outside React and outside the document.
 *
 * The previous build used a small store package; this keeps the same selector
 * shape over `useSyncExternalStore` so no renderer call site changes, and the
 * document is still the only home for budget data.
 */
const listeners = new Set<() => void>();

function setState(patch: Partial<UiState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const initialState = {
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
} as const;

let state: UiState = {
  ...initialState,
  setView: (view) => setState({ view }),
  setMonth: (month) => setState({ month }),
  selectAccount: (selectedAccountId) => setState({ selectedAccountId, view: "accounts" }),
  selectTransaction: (selectedTransactionId) => setState({ selectedTransactionId }),
  setNotice: (message, tone = "info") => setState({ notice: { message, tone } }),
  clearNotice: () => setState({ notice: null }),
  setPaletteOpen: (paletteOpen) => setState({ paletteOpen }),
  setNewTransactionOpen: (newTransactionOpen) => setState({ newTransactionOpen }),
  setReconcileOpen: (reconcileOpen) => setState({ reconcileOpen }),
  setImportOpen: (importOpen) => setState({ importOpen }),
  setNewBudgetOpen: (newBudgetOpen) => setState({ newBudgetOpen }),
  setAccountDialog: (accountDialogOpen, editingAccountId = null) =>
    setState({ accountDialogOpen, editingAccountId }),
  setTargetCategory: (targetCategoryId) => setState({ targetCategoryId }),
  setMoveMoneyOpen: (moveMoneyOpen) => setState({ moveMoneyOpen }),
  resetForBudget: () =>
    setState({
      ...initialState,
      month: monthKeyOfDate(new Date()),
    }),
};

function useUiStoreState<T>(selector: (state: UiState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}

type UiStore = typeof useUiStoreState & {
  getState: () => UiState;
  setState: (patch: Partial<UiState>) => void;
};

export const useUiStore: UiStore = Object.assign(useUiStoreState, {
  getState: () => state,
  setState,
});
