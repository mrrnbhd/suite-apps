import type { BudgetBridge, BudgetSnapshot } from "../../core/index.js";
import { BudgetDocument } from "../../core/index.js";

import { DocumentReplica } from "../store/snapshotStore";
import { type UiValues, useUiStore } from "../state/atoms";

export const NOW = new Date(2026, 2, 15, 12, 0, 0, 0);

export type BudgetFixture = {
  readonly doc: BudgetDocument;
  readonly replica: DocumentReplica;
  readonly snapshot: BudgetSnapshot;
  readonly checking: ReturnType<BudgetDocument["createAccount"]>;
  readonly savings: ReturnType<BudgetDocument["createAccount"]>;
  readonly credit: ReturnType<BudgetDocument["createAccount"]>;
  readonly everyday: ReturnType<BudgetDocument["createCategoryGroup"]>;
  readonly food: ReturnType<BudgetDocument["createCategory"]>;
  readonly rent: ReturnType<BudgetDocument["createCategory"]>;
  readonly transport: ReturnType<BudgetDocument["createCategory"]>;
  readonly fun: ReturnType<BudgetDocument["createCategory"]>;
};

/** A deterministic household budget for the workbench, built by the real document layer. */
export function createFixture(): BudgetFixture {
  const doc = BudgetDocument.create({ name: "Household", currency: "USD", now: NOW });

  const everyday = doc.createCategoryGroup({ name: "Everyday" }, NOW);
  const home = doc.createCategoryGroup({ name: "Home" }, NOW);
  const food = doc.createCategory({ groupId: everyday.id, name: "Food" }, NOW);
  const transport = doc.createCategory({ groupId: everyday.id, name: "Transport" }, NOW);
  const fun = doc.createCategory({ groupId: everyday.id, name: "Fun" }, NOW);
  const rent = doc.createCategory({ groupId: home.id, name: "Rent" }, NOW);

  const checking = doc.createAccount(
    {
      name: "Checking",
      type: "checking",
      startingBalanceMinor: 250_000,
      startingDate: "2026-01-01",
    },
    NOW,
  );
  const savings = doc.createAccount(
    {
      name: "Savings",
      type: "savings",
      startingBalanceMinor: 1_000_000,
      startingDate: "2026-01-01",
    },
    NOW,
  );
  const credit = doc.createAccount(
    { name: "Credit card", type: "credit", startingBalanceMinor: -45_000, startingDate: "2026-01-01" },
    NOW,
  );

  doc.createTransaction(
    {
      accountId: checking.id,
      date: "2026-01-05",
      amountMinor: 620_000,
      categoryId: "rta",
      payeeName: "Employer",
      cleared: "cleared",
    },
    NOW,
  );
  for (const [month, amount] of [
    ["2026-01", -38_000],
    ["2026-02", -41_500],
    ["2026-03", -36_400],
  ] as const) {
    doc.createTransaction(
      {
        accountId: checking.id,
        date: `${month}-08`,
        amountMinor: amount,
        categoryId: food.id,
        payeeName: "Market",
        cleared: "cleared",
      },
      NOW,
    );
  }
  doc.createTransaction(
    {
      accountId: checking.id,
      date: "2026-03-02",
      amountMinor: -120_000,
      categoryId: rent.id,
      payeeName: "Rent Co",
      cleared: "cleared",
    },
    NOW,
  );
  doc.createTransaction(
    {
      accountId: credit.id,
      date: "2026-03-11",
      amountMinor: -12_500,
      categoryId: fun.id,
      payeeName: "Cinema",
      cleared: "uncleared",
    },
    NOW,
  );
  doc.createTransaction(
    {
      accountId: checking.id,
      date: "2026-03-12",
      amountMinor: -6_400,
      categoryId: transport.id,
      payeeName: "Transit",
      cleared: "cleared",
    },
    NOW,
  );
  doc.createTransfer(
    { fromAccount: checking, toAccount: savings, date: "2026-03-14", amountMinor: 50_000 },
    NOW,
  );
  doc.createSplit(
    {
      accountId: checking.id,
      date: "2026-03-13",
      payeeName: "Warehouse",
      splits: [
        { categoryId: food.id, amountMinor: -3_200, memo: "Produce" },
        { categoryId: rent.id, amountMinor: -1_800, memo: "Supplies" },
      ],
    },
    NOW,
  );

  doc.setAssigned("2026-01", food.id, 40_000, NOW);
  doc.setAssigned("2026-02", food.id, 40_000, NOW);
  doc.setAssigned("2026-03", food.id, 45_000, NOW);
  doc.setAssigned("2026-03", rent.id, 120_000, NOW);
  doc.setAssigned("2026-03", transport.id, 10_000, NOW);
  doc.setAssigned("2026-03", fun.id, 8_000, NOW);
  doc.setTarget(food.id, { kind: "monthly", amountMinor: 45_000 }, "2026-03", NOW);
  doc.setTarget(rent.id, { kind: "monthly", amountMinor: 120_000 }, "2026-03", NOW);

  const market = doc.createPayee({ name: "Market", defaultCategoryId: food.id }, NOW);
  doc.createPayee({ name: "Rent Co", defaultCategoryId: rent.id }, NOW);
  doc.createPayee({ name: "Transit", defaultCategoryId: transport.id }, NOW);
  doc.createPayee({ name: "Cinema", defaultCategoryId: fun.id }, NOW);
  void market;

  doc.createRule(
    {
      conditions: [{ field: "payee", op: "contains", value: "market" }],
      actions: [{ field: "setCategory", value: food.id }],
    },
    NOW,
  );
  doc.createRule(
    {
      conditions: [{ field: "importedPayee", op: "contains", value: "rent" }],
      actions: [{ field: "setCategory", value: rent.id }],
    },
    NOW,
  );

  doc.createSchedule(
    {
      accountId: checking.id,
      payeeName: "Rent Co",
      categoryId: rent.id,
      amountMinor: -120_000,
      frequency: "monthly",
      anchorDate: "2026-01-01",
    },
    NOW,
  );
  doc.createSchedule(
    {
      accountId: checking.id,
      payeeName: "Music",
      categoryId: fun.id,
      amountMinor: -1_500,
      frequency: "monthly",
      anchorDate: "2026-03-20",
    },
    NOW,
  );

  doc.reconcileAccount(
    { accountId: savings.id, statementDate: "2026-02-28", statementBalanceMinor: 1_050_000 },
    NOW,
  );

  return {
    doc,
    replica: new DocumentReplica(doc),
    snapshot: doc.getSnapshot(),
    checking,
    savings,
    credit,
    everyday,
    food,
    rent,
    transport,
    fun,
  };
}

export function stubBridge(overrides: Partial<BudgetBridge> = {}): void {
  const bridge = {
    commit: () => Promise.resolve(undefined),
    exportBudget: () => Promise.resolve({ canceled: true }),
    exportRecords: () => Promise.resolve({ canceled: true }),
    listBudgets: () => Promise.resolve([]),
    ...overrides,
  } as unknown as BudgetBridge;
  Object.assign(globalThis, { suiteBudget: bridge });
}

export const defaultUi: UiValues = {
  view: "plan",
  month: "2026-03",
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
};

export function seedUi(patch: Partial<UiValues> = {}): void {
  useUiStore.setState({ ...defaultUi, ...patch });
}
