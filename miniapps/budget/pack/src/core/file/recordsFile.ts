import { Effect, Result, Schema } from "effect";

import {
  accountSchema,
  type Mutable,
  type BudgetSnapshot,
  budgetMetaSchema,
  SCHEMA_VERSION,
  categoryGroupSchema,
  categorySchema,
  dashboardSchema,
  monthlyBudgetSchema,
  payeeSchema,
  reconciliationSchema,
  ruleSchema,
  scheduleBatchSchema,
  scheduleSchema,
  settingsSchema,
  targetSchema,
  timestampSchema,
  transactionSchema,
  widgetSchema,
} from "../schema";

export const RECORDS_FORMAT = "suite.budget.records";
export const RECORDS_VERSION = 1;

export const recordsEnvelopeSchema = Schema.Struct({
  format: Schema.Literal(RECORDS_FORMAT),
  formatVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  schemaVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  exportedAt: timestampSchema,
  meta: budgetMetaSchema,
  settings: settingsSchema,
  accounts: Schema.Array(accountSchema),
  categoryGroups: Schema.Array(categoryGroupSchema),
  categories: Schema.Array(categorySchema),
  targets: Schema.Array(targetSchema),
  monthlyBudgets: Schema.Array(monthlyBudgetSchema),
  transactions: Schema.Array(transactionSchema),
  payees: Schema.Array(payeeSchema),
  rules: Schema.Array(ruleSchema),
  schedules: Schema.Array(scheduleSchema),
  scheduleBatches: Schema.Array(scheduleBatchSchema).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  reconciliations: Schema.Array(reconciliationSchema),
  dashboards: Schema.Array(dashboardSchema),
  widgets: Schema.Array(widgetSchema),
});

export type RecordsEnvelope = Mutable<Schema.Schema.Type<typeof recordsEnvelopeSchema>>;

export type RecordsFileErrorCode =
  | "not-json"
  | "wrong-format"
  | "unsupported-version"
  | "invalid-records";

export class RecordsFileError extends Schema.TaggedError<RecordsFileError>()("RecordsFileError", {
  code: Schema.Literals([
    "not-json",
    "wrong-format",
    "unsupported-version",
    "invalid-records",
  ]),
  message: Schema.String,
  problems: Schema.Array(Schema.String),
}) {
  constructor(code: RecordsFileErrorCode, message: string, problems: string[] = []) {
    super({ code, message, problems });
  }
}

export function encodeRecords(snapshot: BudgetSnapshot, now: Date = new Date()): string {
  const envelope: RecordsEnvelope = {
    format: RECORDS_FORMAT,
    formatVersion: RECORDS_VERSION,
    schemaVersion: snapshot.meta.schemaVersion,
    exportedAt: now.toISOString(),
    meta: snapshot.meta,
    settings: snapshot.settings,
    accounts: snapshot.accounts,
    categoryGroups: snapshot.categoryGroups,
    categories: snapshot.categories,
    targets: snapshot.targets,
    monthlyBudgets: snapshot.monthlyBudgets,
    transactions: snapshot.transactions,
    payees: snapshot.payees,
    rules: snapshot.rules,
    schedules: snapshot.schedules,
    scheduleBatches: snapshot.scheduleBatches,
    reconciliations: snapshot.reconciliations,
    dashboards: snapshot.dashboards,
    widgets: snapshot.widgets,
  };
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

export function decodeRecords(raw: string): Result.Result<BudgetSnapshot, RecordsFileError> {
  const parsed = Result.try({
    try: (): unknown => JSON.parse(raw),
    catch: () => new RecordsFileError("not-json", "The file is not valid JSON"),
  });
  if (Result.isFailure(parsed)) return Result.fail(parsed.failure);

  const value = parsed.success;
  if (
    typeof value !== "object" ||
    value === null ||
    (value as { format?: unknown }).format !== RECORDS_FORMAT
  ) {
    return Result.fail(
      new RecordsFileError("wrong-format", "The file is not a Suite Budget records export"),
    );
  }
  if ((value as { formatVersion?: number }).formatVersion !== undefined) {
    const version = (value as { formatVersion: number }).formatVersion;
    if (version > RECORDS_VERSION) {
      return Result.fail(
        new RecordsFileError(
          "unsupported-version",
          `Records version ${version} is newer than this build understands`,
        ),
      );
    }
  }

  const claimedSchema = claimedSchemaVersion(value);
  if (claimedSchema !== null && claimedSchema > SCHEMA_VERSION) {
    return Result.fail(
      new RecordsFileError(
        "unsupported-version",
        `This budget uses Suite Budget schema ${claimedSchema}; this build understands up to ` +
          `${SCHEMA_VERSION}. Open it in a newer Suite Budget.`,
      ),
    );
  }

  const result = Schema.decodeUnknownResult(recordsEnvelopeSchema)(value);
  if (Result.isFailure(result)) {
    return Result.fail(
      new RecordsFileError(
        "invalid-records",
        "The records file does not match the budget schema",
        result.failure.message.split("\n"),
      ),
    );
  }

  // The decode above already produced fresh objects; `toSnapshot` asks for the
  // mutable shape `encodeRecords` writes back, so this is a type-level narrowing
  // of the same value rather than a second decode.
  const snapshot = toSnapshot(result.success as RecordsEnvelope);
  const problems = validateReferences(snapshot);
  if (problems.length > 0) {
    return Result.fail(
      new RecordsFileError("invalid-records", "The records file has broken references", problems),
    );
  }
  return Result.succeed(snapshot);
}

/** A parsed JSON object. `Object.prototype.toString` avoids the `typeof null` trap. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === "[object Object]";
}

/** The highest schema version the envelope or its meta claims, before decoding can drop fields. */
function claimedSchemaVersion(value: unknown): number | null {
  if (!isRecord(value)) return null;
  const envelope = value;
  const versions: number[] = [];
  if (typeof envelope.schemaVersion === "number") versions.push(envelope.schemaVersion);
  if (typeof envelope.meta === "object" && envelope.meta !== null) {
    const meta = envelope.meta as { schemaVersion?: unknown };
    if (typeof meta.schemaVersion === "number") versions.push(meta.schemaVersion);
  }
  return versions.length === 0 ? null : Math.max(...versions);
}

function toSnapshot(envelope: RecordsEnvelope): BudgetSnapshot {
  return {
    meta: envelope.meta,
    settings: envelope.settings,
    accounts: [...envelope.accounts],
    categoryGroups: [...envelope.categoryGroups],
    categories: [...envelope.categories],
    targets: [...envelope.targets],
    monthlyBudgets: [...envelope.monthlyBudgets],
    transactions: [...envelope.transactions],
    payees: [...envelope.payees],
    rules: [...envelope.rules],
    schedules: [...envelope.schedules],
    scheduleBatches: [...envelope.scheduleBatches],
    reconciliations: [...envelope.reconciliations],
    dashboards: [...envelope.dashboards],
    widgets: [...envelope.widgets],
  };
}

export function validateReferences(snapshot: BudgetSnapshot): string[] {
  const problems: string[] = [];
  const accountIds = new Set(snapshot.accounts.map((account) => account.id));
  const groupIds = new Set(snapshot.categoryGroups.map((group) => group.id));
  const categoryIds = new Set(snapshot.categories.map((category) => category.id));
  const payeeIds = new Set(snapshot.payees.map((payee) => payee.id));
  const transactionIds = new Set(snapshot.transactions.map((transaction) => transaction.id));
  const dashboardIds = new Set(snapshot.dashboards.map((dashboard) => dashboard.id));

  const unique = (label: string, ids: readonly string[]): void => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`${label} ${id} is duplicated`);
      seen.add(id);
    }
  };
  unique(
    "account",
    snapshot.accounts.map((account) => account.id),
  );
  unique(
    "category group",
    snapshot.categoryGroups.map((group) => group.id),
  );
  unique(
    "category",
    snapshot.categories.map((category) => category.id),
  );
  unique(
    "target",
    snapshot.targets.map((target) => target.id),
  );
  unique(
    "transaction",
    snapshot.transactions.map((transaction) => transaction.id),
  );
  unique(
    "payee",
    snapshot.payees.map((payee) => payee.id),
  );
  unique(
    "rule",
    snapshot.rules.map((rule) => rule.id),
  );
  unique(
    "schedule",
    snapshot.schedules.map((schedule) => schedule.id),
  );

  for (const category of snapshot.categories) {
    if (!groupIds.has(category.groupId)) problems.push(`category ${category.id} has no group`);
  }
  for (const target of snapshot.targets) {
    if (!categoryIds.has(target.categoryId)) problems.push(`target ${target.id} has no category`);
    if (target.accountId && !accountIds.has(target.accountId)) {
      problems.push(`target ${target.id} has no account`);
    }
  }
  for (const budget of snapshot.monthlyBudgets) {
    if (!categoryIds.has(budget.categoryId)) {
      problems.push(`budget ${budget.month}:${budget.categoryId} has no category`);
    }
  }
  for (const transaction of snapshot.transactions) {
    if (!accountIds.has(transaction.accountId)) {
      problems.push(`transaction ${transaction.id} has no account`);
    }
    if (
      transaction.categoryId &&
      transaction.categoryId !== "rta" &&
      !categoryIds.has(transaction.categoryId)
    ) {
      problems.push(`transaction ${transaction.id} has no category`);
    }
    if (transaction.payeeId && !payeeIds.has(transaction.payeeId)) {
      problems.push(`transaction ${transaction.id} has no payee`);
    }
    if (transaction.parentId && !transactionIds.has(transaction.parentId)) {
      problems.push(`transaction ${transaction.id} has no parent`);
    }
    if (transaction.transferAccountId && !accountIds.has(transaction.transferAccountId)) {
      problems.push(`transaction ${transaction.id} has no transfer account`);
    }
  }
  for (const schedule of snapshot.schedules) {
    if (!accountIds.has(schedule.accountId))
      problems.push(`schedule ${schedule.id} has no account`);
    if (schedule.categoryId && !categoryIds.has(schedule.categoryId)) {
      problems.push(`schedule ${schedule.id} has no category`);
    }
    if (schedule.payeeId && !payeeIds.has(schedule.payeeId)) {
      problems.push(`schedule ${schedule.id} has no payee`);
    }
  }
  for (const reconciliation of snapshot.reconciliations) {
    if (!accountIds.has(reconciliation.accountId)) {
      problems.push(`reconciliation ${reconciliation.id} has no account`);
    }
  }
  for (const widget of snapshot.widgets) {
    if (!dashboardIds.has(widget.dashboardId)) {
      problems.push(`widget ${widget.id} has no dashboard`);
    }
  }
  return problems;
}
