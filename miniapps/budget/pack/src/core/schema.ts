import { Effect, Schema } from "effect";

/**
 * Budget's document format.
 *
 * Money is always an integer number of minor units; a currency and its scale
 * live in `settings` and are passed explicitly everywhere else. Every record is
 * an Effect `Schema` so an untrusted stored value is decoded once at the
 * document boundary and the rest of the core works with the parsed type.
 */

/** The version this build writes. */
export const SCHEMA_VERSION = 2 as const;
/** The version the previous build wrote; `migrateBudgetSnapshot` reads it. */
export const LEGACY_SCHEMA_VERSION = 1 as const;

export const READY_TO_ASSIGN = "rta";
/** The name an export writes for income. An import maps it back to `READY_TO_ASSIGN`. */
export const READY_TO_ASSIGN_NAME = "Ready to Assign";

const timestamp = Schema.String.check(
  Schema.makeFilter((value: string) =>
    Number.isNaN(Date.parse(value)) ? "Expected an ISO timestamp" : undefined,
  ),
);

const dateKey = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u, { message: "Expected a yyyy-MM-dd date" }),
);

const monthKey = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/u, { message: "Expected a yyyy-MM month" }),
);

const amountMinor = Schema.Int;

const nonEmpty = Schema.String.check(Schema.isMinLength(1));

const accountType = Schema.Literals(["checking", "savings", "cash", "credit", "loan"]);

const clearedStatus = Schema.Literals(["uncleared", "cleared", "reconciled"]);

const transactionFlag = Schema.Literals(["red", "orange", "yellow", "green", "blue", "purple"]);

const targetKind = Schema.Literals([
  "monthly",
  "needed_for_spending",
  "savings_balance",
  "debt_payoff",
]);

const ruleStage = Schema.Literals(["pre", "default", "post"]);

const ruleField = Schema.Literals([
  "importedPayee",
  "payee",
  "account",
  "category",
  "date",
  "memo",
  "amount",
  "cleared",
]);

const ruleOperator = Schema.Literals([
  "is",
  "isNot",
  "contains",
  "doesNotContain",
  "matches",
  "oneOf",
  "notOneOf",
]);

const ruleActionField = Schema.Literals([
  "setPayee",
  "setCategory",
  "setMemo",
  "setFlag",
  "setCleared",
]);

const scheduleFrequency = Schema.Literals(["daily", "weekly", "monthly", "yearly"]);

const widgetKind = Schema.Literals([
  "ready_to_assign",
  "net_worth",
  "spending",
  "income_expense",
  "cash_flow",
  "budget_vs_actual",
  "age_of_money",
  "text",
]);

const reportRange = Schema.Literals(["1m", "3m", "6m", "12m", "ytd", "all"]);

const importSource = Schema.Literals(["csv", "qif", "json", "budget"]);

const withDefault = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefault<S>(Effect.succeed(value))(schema);

const loanTerms = withDefault(
  Schema.NullOr(
    Schema.Struct({
      originalBalanceMinor: amountMinor,
      interestRateBps: withDefault(
        Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 })),
        0,
      ),
      minimumPaymentMinor: withDefault(Schema.NullOr(amountMinor), null),
    }),
  ),
  null,
);

export const accountSchema = Schema.Struct({
  id: nonEmpty,
  name: nonEmpty,
  type: accountType,
  onBudget: withDefault(Schema.Boolean, true),
  note: withDefault(Schema.String, ""),
  creditLimitMinor: withDefault(Schema.NullOr(amountMinor), null),
  loan: loanTerms,
  closedAt: withDefault(Schema.NullOr(timestamp), null),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const categoryGroupSchema = Schema.Struct({
  id: nonEmpty,
  name: nonEmpty,
  order: withDefault(Schema.Number, 0),
  hidden: withDefault(Schema.Boolean, false),
  createdAt: timestamp,
});

export const categorySchema = Schema.Struct({
  id: nonEmpty,
  groupId: nonEmpty,
  name: nonEmpty,
  order: withDefault(Schema.Number, 0),
  hidden: withDefault(Schema.Boolean, false),
  note: withDefault(Schema.String, ""),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const targetShape = Schema.Struct({
  id: nonEmpty,
  categoryId: nonEmpty,
  kind: targetKind,
  amountMinor: Schema.Int.check(Schema.isGreaterThan(0)),
  dueMonth: withDefault(Schema.NullOr(monthKey), null),
  accountId: withDefault(Schema.NullOr(Schema.String), null),
  startsOn: monthKey,
  endsOn: withDefault(Schema.NullOr(monthKey), null),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const targetFilter = Schema.makeFilter((target: Schema.Schema.Type<typeof targetShape>) => {
  const issues: { path: [string]; issue: string }[] = [];
  if (
    (target.kind === "needed_for_spending" || target.kind === "savings_balance") &&
    target.dueMonth === null
  ) {
    issues.push({ path: ["dueMonth"], issue: "A dated target needs a due month" });
  }
  if (target.kind === "debt_payoff" && target.accountId === null) {
    issues.push({ path: ["accountId"], issue: "A debt payoff target needs an account" });
  }
  return issues;
});

export const targetSchema = targetShape.check(targetFilter);

export const monthlyBudgetSchema = Schema.Struct({
  month: monthKey,
  categoryId: nonEmpty,
  assignedMinor: amountMinor,
  updatedAt: timestamp,
});

export const importedMetaSchema = withDefault(
  Schema.NullOr(
    Schema.Struct({
      source: importSource,
      externalId: withDefault(Schema.NullOr(Schema.String), null),
      importedAt: timestamp,
      originalPayee: withDefault(Schema.String, ""),
    }),
  ),
  null,
);

export const transactionSchema = Schema.Struct({
  id: nonEmpty,
  accountId: nonEmpty,
  date: dateKey,
  payeeId: withDefault(Schema.NullOr(Schema.String), null),
  payeeName: withDefault(Schema.String, ""),
  categoryId: withDefault(Schema.NullOr(Schema.String), null),
  amountMinor: amountMinor.check(
    Schema.makeFilter((value: number) =>
      value === 0 ? "A transaction cannot be zero" : undefined,
    ),
  ),
  memo: withDefault(Schema.String, ""),
  cleared: withDefault(clearedStatus, "uncleared"),
  flag: withDefault(Schema.NullOr(transactionFlag), null),
  transferId: withDefault(Schema.NullOr(Schema.String), null),
  transferAccountId: withDefault(Schema.NullOr(Schema.String), null),
  parentId: withDefault(Schema.NullOr(Schema.String), null),
  scheduledId: withDefault(Schema.NullOr(Schema.String), null),
  imported: importedMetaSchema,
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const payeeSchema = Schema.Struct({
  id: nonEmpty,
  name: nonEmpty,
  defaultCategoryId: withDefault(Schema.NullOr(Schema.String), null),
  lastCategoryId: withDefault(Schema.NullOr(Schema.String), null),
  learn: withDefault(Schema.Boolean, true),
  archivedAt: withDefault(Schema.NullOr(timestamp), null),
  createdAt: timestamp,
});

export const ruleConditionSchema = Schema.Struct({
  field: ruleField,
  op: ruleOperator,
  value: Schema.String,
});

export const ruleActionSchema = Schema.Struct({
  field: ruleActionField,
  value: Schema.String,
});

export const ruleSchema = Schema.Struct({
  id: nonEmpty,
  stage: withDefault(ruleStage, "default"),
  enabled: withDefault(Schema.Boolean, true),
  conditions: Schema.Array(ruleConditionSchema).check(Schema.isMinLength(1)),
  actions: Schema.Array(ruleActionSchema).check(Schema.isMinLength(1)),
  source: withDefault(Schema.Literals(["user", "learned"]), "user"),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const scheduleSchema = Schema.Struct({
  id: nonEmpty,
  accountId: nonEmpty,
  payeeId: withDefault(Schema.NullOr(Schema.String), null),
  payeeName: withDefault(Schema.String, ""),
  categoryId: withDefault(Schema.NullOr(Schema.String), null),
  amountMinor: amountMinor,
  memo: withDefault(Schema.String, ""),
  flag: withDefault(Schema.NullOr(transactionFlag), null),
  frequency: scheduleFrequency,
  interval: withDefault(Schema.Int.check(Schema.isGreaterThan(0)), 1),
  anchorDate: dateKey,
  nextDate: dateKey,
  endDate: withDefault(Schema.NullOr(dateKey), null),
  autoEnter: withDefault(Schema.Boolean, false),
  createdAt: timestamp,
  updatedAt: timestamp,
});

/** One schedule's share of an automatic-entry batch, enough to undo it after a restart. */
export const scheduleBatchRunSchema = Schema.Struct({
  scheduleId: nonEmpty,
  nextDateBefore: dateKey,
  postedCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

/**
 * A document-owned record of what auto-entry posted, so the review notice and its undo
 * survive closing the app. `undoneAt` keeps an undo from being applied twice.
 */
export const scheduleBatchSchema = Schema.Struct({
  id: nonEmpty,
  createdAt: timestamp,
  transactionIds: Schema.Array(nonEmpty),
  totalAmountMinor: amountMinor,
  runs: Schema.Array(scheduleBatchRunSchema),
  undoneAt: withDefault(Schema.NullOr(timestamp), null),
});

export const reconciliationSchema = Schema.Struct({
  id: nonEmpty,
  accountId: nonEmpty,
  statementDate: dateKey,
  statementBalanceMinor: amountMinor,
  adjustmentTransactionId: withDefault(Schema.NullOr(Schema.String), null),
  createdAt: timestamp,
});

export const dashboardSchema = Schema.Struct({
  id: nonEmpty,
  name: nonEmpty,
  order: withDefault(Schema.Number, 0),
  createdAt: timestamp,
});

export const widgetSchema = Schema.Struct({
  id: nonEmpty,
  dashboardId: nonEmpty,
  kind: widgetKind,
  order: withDefault(Schema.Number, 0),
  range: withDefault(reportRange, "6m"),
  accountId: withDefault(Schema.NullOr(Schema.String), null),
  categoryGroupId: withDefault(Schema.NullOr(Schema.String), null),
  text: withDefault(Schema.String, ""),
  createdAt: timestamp,
});

export const settingsSchema = Schema.Struct({
  currency: withDefault(Schema.String.check(Schema.isBetweenLength(3, 3)), "USD"),
  currencyScale: withDefault(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 })), 2),
  firstDayOfWeek: withDefault(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 })), 0),
  upcomingDays: withDefault(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 365 })), 30),
  theme: withDefault(Schema.Literals(["system", "light", "dark"]), "system"),
  privacyAmounts: withDefault(Schema.Boolean, false),
});

export const budgetMetaSchema = Schema.Struct({
  budgetId: nonEmpty,
  name: withDefault(nonEmpty, "Budget"),
  schemaVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  createdAt: timestamp,
});

export type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

export type AccountType = Schema.Schema.Type<typeof accountType>;
export type ClearedStatus = Schema.Schema.Type<typeof clearedStatus>;
export type TransactionFlag = Schema.Schema.Type<typeof transactionFlag>;
export type TargetKind = Schema.Schema.Type<typeof targetKind>;
export type RuleStage = Schema.Schema.Type<typeof ruleStage>;
export type RuleField = Schema.Schema.Type<typeof ruleField>;
export type RuleOperator = Schema.Schema.Type<typeof ruleOperator>;
export type RuleActionField = Schema.Schema.Type<typeof ruleActionField>;
export type ScheduleFrequency = Schema.Schema.Type<typeof scheduleFrequency>;
export type WidgetKind = Schema.Schema.Type<typeof widgetKind>;
export type ReportRange = Schema.Schema.Type<typeof reportRange>;
export type ImportSource = Schema.Schema.Type<typeof importSource>;

export type LoanTerms = Mutable<Schema.Schema.Type<typeof loanTerms>>;
export type Account = Mutable<Schema.Schema.Type<typeof accountSchema>>;
export type CategoryGroup = Mutable<Schema.Schema.Type<typeof categoryGroupSchema>>;
export type Category = Mutable<Schema.Schema.Type<typeof categorySchema>>;
export type Target = Mutable<Schema.Schema.Type<typeof targetSchema>>;
export type MonthlyBudget = Mutable<Schema.Schema.Type<typeof monthlyBudgetSchema>>;
export type ImportedMeta = Mutable<Schema.Schema.Type<typeof importedMetaSchema>>;
export type Transaction = Mutable<Schema.Schema.Type<typeof transactionSchema>>;
export type Payee = Mutable<Schema.Schema.Type<typeof payeeSchema>>;
export type RuleCondition = Mutable<Schema.Schema.Type<typeof ruleConditionSchema>>;
export type RuleAction = Mutable<Schema.Schema.Type<typeof ruleActionSchema>>;
export type Rule = Mutable<Schema.Schema.Type<typeof ruleSchema>>;
export type Schedule = Mutable<Schema.Schema.Type<typeof scheduleSchema>>;
export type ScheduleBatchRun = Mutable<Schema.Schema.Type<typeof scheduleBatchRunSchema>>;
export type ScheduleBatch = Mutable<Schema.Schema.Type<typeof scheduleBatchSchema>>;
export type Reconciliation = Mutable<Schema.Schema.Type<typeof reconciliationSchema>>;
export type Dashboard = Mutable<Schema.Schema.Type<typeof dashboardSchema>>;
export type Widget = Mutable<Schema.Schema.Type<typeof widgetSchema>>;
export type Settings = Mutable<Schema.Schema.Type<typeof settingsSchema>>;
export type BudgetMeta = Mutable<Schema.Schema.Type<typeof budgetMetaSchema>>;

export type BudgetSnapshot = {
  meta: BudgetMeta;
  settings: Settings;
  accounts: Account[];
  categoryGroups: CategoryGroup[];
  categories: Category[];
  targets: Target[];
  monthlyBudgets: MonthlyBudget[];
  transactions: Transaction[];
  payees: Payee[];
  rules: Rule[];
  schedules: Schedule[];
  scheduleBatches: ScheduleBatch[];
  reconciliations: Reconciliation[];
  dashboards: Dashboard[];
  widgets: Widget[];
};

export const timestampSchema = timestamp;
export const dateKeySchema = dateKey;
export const monthKeySchema = monthKey;
export const amountMinorSchema = amountMinor;
export const accountTypeSchema = accountType;
export const clearedStatusSchema = clearedStatus;
export const transactionFlagSchema = transactionFlag;
export const targetKindSchema = targetKind;
export const ruleStageSchema = ruleStage;
export const ruleFieldSchema = ruleField;
export const ruleOperatorSchema = ruleOperator;
export const ruleActionFieldSchema = ruleActionField;
export const scheduleFrequencySchema = scheduleFrequency;
export const widgetKindSchema = widgetKind;
export const reportRangeSchema = reportRange;
export const importSourceSchema = importSource;
export const loanTermsSchema = loanTerms;

/** Decode a stored record synchronously, for the Loro writer's own invariants. */
export function decodeSync<S extends Schema.Constraint>(
  schema: S,
  value: unknown,
): Mutable<Schema.Schema.Type<S>> {
  return Schema.decodeUnknownSync(
    schema as unknown as Schema.ConstraintDecoder<unknown>,
  )(value) as Mutable<Schema.Schema.Type<S>>;
}
