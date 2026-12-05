import type { BudgetBridge } from "../../core/index.js";

declare global {
  interface Window {
    suiteBudget?: BudgetBridge;
  }
}
