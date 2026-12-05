import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";

import { decodeBudgetFile } from "../file/budgetFile";
import { decodeRecords } from "../file/recordsFile";
import { BudgetDocument, BudgetDocumentError } from "./BudgetDocument";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const budgetFile = gunzipSync(readFileSync(join(fixtures, "current-v1.budget.gz"))).toString(
  "utf8",
);
const recordsFile = gunzipSync(readFileSync(join(fixtures, "current-v1.records.json.gz"))).toString(
  "utf8",
);

describe("the version 1 migration", () => {
  it("opens a real budget file the previous build exported", () => {
    // The fixture was written by the version 1 document and its own export code.
    const envelope = JSON.parse(budgetFile) as { schemaVersion: number };
    expect(envelope.schemaVersion).toBe(1);

    const decoded = decodeBudgetFile(budgetFile);
    if (Result.isFailure(decoded)) throw decoded.failure;

    const doc = BudgetDocument.fromSnapshot(decoded.success);
    const snapshot = doc.getSnapshot();

    expect(snapshot.meta.schemaVersion).toBe(2);
    expect(snapshot.meta.name).toBe("Household");
    expect(snapshot.accounts.map((account) => account.name).sort()).toEqual([
      "Checking",
      "Savings",
    ]);
    expect(snapshot.categoryGroups.map((group) => group.name)).toEqual(["Living"]);
    expect(snapshot.categories.map((category) => category.name).sort()).toEqual(["Food", "Rent"]);
    expect(snapshot.transactions.length).toBeGreaterThan(0);
    expect(snapshot.settings).toMatchObject({ currency: "USD", theme: "dark" });
    expect(snapshot.rules).toHaveLength(1);
    expect(snapshot.schedules).toHaveLength(1);
    expect(snapshot.reconciliations).toHaveLength(1);

    // The migrated snapshot is itself a version 2 file and opening it again is stable.
    const reopened = BudgetDocument.fromSnapshot(doc.snapshot());
    expect(reopened.getSnapshot()).toEqual(snapshot);
  });

  it("opens the version 1 records export at the current schema version", () => {
    const decoded = decodeRecords(recordsFile);
    if (Result.isFailure(decoded)) throw decoded.failure;
    expect(decoded.success.meta.schemaVersion).toBe(1);

    const doc = BudgetDocument.fromRecords(decoded.success);
    const snapshot = doc.getSnapshot();
    expect(snapshot.meta.schemaVersion).toBe(2);
    expect(snapshot.meta.name).toBe("Household");
    expect(snapshot.accounts).toHaveLength(2);
    expect(snapshot.transactions.length).toBeGreaterThan(0);
  });

  it("refuses a records snapshot that claims a newer schema", () => {
    const decoded = decodeRecords(recordsFile);
    if (Result.isFailure(decoded)) throw decoded.failure;
    const newer = {
      ...decoded.success,
      meta: { ...decoded.success.meta, schemaVersion: 99 },
    };

    // A caller that skips `decodeRecords` must not get the original silent relabel.
    expect(() => BudgetDocument.fromRecords(newer)).toThrow(BudgetDocumentError);
    expect(() => BudgetDocument.fromRecords(newer)).toThrow(/schema 99/u);
  });

  it("refuses a records export whose envelope names a newer schema", () => {
    const envelope = JSON.parse(recordsFile) as Record<string, unknown>;
    envelope.schemaVersion = 99;

    const decoded = decodeRecords(JSON.stringify(envelope));
    if (Result.isSuccess(decoded)) throw new Error("a newer schema was accepted");
    expect(decoded.failure.code).toBe("unsupported-version");
    expect(decoded.failure.message).toContain("schema 99");
    expect(decoded.failure.message).toContain("newer Suite Budget");
  });

  it("refuses a records export whose meta names a newer schema", () => {
    const envelope = JSON.parse(recordsFile) as {
      meta: Record<string, unknown>;
      schemaVersion: number;
    };
    envelope.schemaVersion = 1;
    envelope.meta.schemaVersion = 99;

    const decoded = decodeRecords(JSON.stringify(envelope));
    if (Result.isSuccess(decoded)) throw new Error("a newer meta schema was accepted");
    expect(decoded.failure.code).toBe("unsupported-version");
    expect(decoded.failure.message).toContain("schema 99");
  });

  it("reports an unparsable records meta instead of throwing", () => {
    const envelope = JSON.parse(recordsFile) as {
      meta: Record<string, unknown>;
      schemaVersion: number;
    };
    envelope.meta.schemaVersion = "two";

    const decoded = decodeRecords(JSON.stringify(envelope));
    if (Result.isSuccess(decoded)) throw new Error("an unparsable meta was accepted");
    expect(decoded.failure.code).toBe("invalid-records");
  });

  it("reports a corrupt migration meta as a BudgetDocumentError", () => {
    const doc = BudgetDocument.create({ name: "Corrupt" });
    doc.loro.getMap("meta").set("schemaVersion", "one");

    expect(() => BudgetDocument.fromSnapshot(doc.snapshot())).toThrow(BudgetDocumentError);
  });
});
