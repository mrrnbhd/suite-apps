import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";

import {
  type CsvMapping,
  BudgetDocument,
  findDuplicateCandidates,
  type ImportRow,
  parseCsv,
  parseQif,
  READY_TO_ASSIGN,
  reservedCategoryId,
  transferDirection,
} from "../index";

const mapping: CsvMapping = {
  delimiter: ",",
  hasHeader: true,
  skipRows: 0,
  dateColumn: 0,
  dateFormat: "us",
  payeeColumn: 1,
  memoColumn: 2,
  amountColumn: 3,
  inflowColumn: null,
  outflowColumn: null,
  categoryColumn: 4,
  negate: false,
};

describe("parseCsv", () => {
  it("should read quotes, dates, amounts, and categories", () => {
    const text = `Date,Payee,Memo,Amount,Category
01/05/2026,"Shop, Inc",Lunch,"-12.34",Food
01/06/2026,Employer,Salary,"2,000.00",`;
    const result = parseCsv(text, mapping, "USD", 2);
    if (Result.isFailure(result)) throw result.failure;
    expect(result.success.errors).toHaveLength(0);
    expect(result.success.rows).toHaveLength(2);
    expect(result.success.rows[0]).toMatchObject({
      date: "2026-01-05",
      amountMinor: -1234,
      payeeName: "Shop, Inc",
      categoryName: "Food",
    });
    expect(result.success.rows[1]?.amountMinor).toBe(200_000);
    expect(result.success.rows[1]?.categoryName).toBeNull();
  });

  it("should read separate inflow and outflow columns", () => {
    const text = `Date,Payee,In,Out
2026-01-05,Employer,2000.00,
2026-01-06,Shop,,12.34`;
    const result = parseCsv(
      text,
      {
        ...mapping,
        dateFormat: "iso",
        memoColumn: null,
        amountColumn: null,
        inflowColumn: 2,
        outflowColumn: 3,
        categoryColumn: null,
      },
      "USD",
      2,
    );
    if (Result.isFailure(result)) throw result.failure;
    expect(result.success.rows[0]?.amountMinor).toBe(200_000);
    expect(result.success.rows[1]?.amountMinor).toBe(-1234);
  });

  it("should report a bad row without dropping the good ones", () => {
    const text = `Date,Payee,Memo,Amount,Category
01/05/2026,Shop,,nope,Food
01/06/2026,Market,,"-5.00",Food`;
    const result = parseCsv(text, mapping, "USD", 2);
    if (Result.isFailure(result)) throw result.failure;
    expect(result.success.errors).toHaveLength(1);
    expect(result.success.rows).toHaveLength(1);
  });

  it("should skip leading rows before the header", () => {
    const text = `Account export
Date,Payee,Memo,Amount,Category
01/05/2026,Shop,,-12.34,Food`;
    const result = parseCsv(text, { ...mapping, skipRows: 1 }, "USD", 2);
    if (Result.isFailure(result)) throw result.failure;
    expect(result.success.rows).toHaveLength(1);
    expect(result.success.rows[0]?.payeeName).toBe("Shop");
  });
});

describe("parseQif", () => {
  it("should read records, splits, and transfers", () => {
    const text = `!Type:Bank
D1/05/2026
T-12.34
PShop
MLunch
LFood
C*
^
D1/06/2026
T-100.00
PMarket
LFood:Groceries
SFood:Groceries
EProduce
$-60.00
SHousehold
E
$-40.00
^
D1/07/2026
T-500.00
PTransfer
L[Savings]
^
`;
    const result = parseQif(text, "USD", 2, { dateFormat: "us" });
    if (Result.isFailure(result)) throw result.failure;
    expect(result.success.rows).toHaveLength(3);
    expect(result.success.rows[0]).toMatchObject({
      date: "2026-01-05",
      amountMinor: -1234,
      categoryName: "Food",
      cleared: "cleared",
    });
    expect(result.success.rows[1]?.splits).toHaveLength(2);
    expect(result.success.rows[1]?.splits[0]?.amountMinor).toBe(-6000);
    expect(result.success.rows[2]).toMatchObject({
      categoryName: null,
      transferAccountName: "Savings",
    });
  });
});

describe("import edges", () => {
  it("should report an empty file instead of an empty batch", () => {
    expect(Result.isFailure(parseCsv("", mapping, "USD", 2))).toBe(true);
    expect(Result.isFailure(parseCsv("Date,Payee,Memo,Amount,Category\n", mapping, "USD", 2))).toBe(true);
    expect(Result.isFailure(parseQif("", "USD", 2, { dateFormat: "us" }))).toBe(true);
  });

  it("should name the first bad row when no row can be read", () => {
    const text = `Date,Payee,Memo,Amount,Category
not-a-date,Shop,,.,Food
01/06/2026,Market,,nope,Food`;
    const result = parseCsv(text, mapping, "USD", 2);

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isSuccess(result)) return;
    expect(result.failure.code).toBe("unreadable");
    expect(result.failure.message).toContain("row 2");
  });

  it("should keep a separator-only amount out of the money", () => {
    const text = `Date,Payee,Memo,Amount,Category
01/05/2026,Shop,,.,Food
01/06/2026,Market,,"-5.00",Food`;
    const result = parseCsv(text, mapping, "USD", 2);
    if (Result.isFailure(result)) throw result.failure;

    expect(result.success.errors).toHaveLength(1);
    expect(result.success.errors[0]?.row).toBe(2);
    expect(result.success.rows.map((row) => row.amountMinor)).toEqual([-500]);
  });

  it("should read a BOM, CRLF and a quoted line break", () => {
    const text =
      '\uFEFFDate,Payee,Memo,Amount,Category\r\n01/05/2026,Shop,"Line one\nLine two",-12.34,Food\r\n';
    const result = parseCsv(text, mapping, "USD", 2);
    if (Result.isFailure(result)) throw result.failure;

    expect(result.success.rows).toHaveLength(1);
    expect(result.success.rows[0]).toMatchObject({
      payeeName: "Shop",
      memo: "Line one\nLine two",
      amountMinor: -1234,
    });
  });

  it("should map the reserved Ready to Assign name back to income", () => {
    expect(reservedCategoryId("Ready to Assign")).toBe(READY_TO_ASSIGN);
    expect(reservedCategoryId("  ready to assign ")).toBe(READY_TO_ASSIGN);
    expect(reservedCategoryId("Ready to Assign (income)")).toBeNull();
    expect(reservedCategoryId(null)).toBeNull();
  });

  it("should read a transfer's direction from the register being imported", () => {
    const outbound: ImportRow = {
      date: "2026-01-05",
      amountMinor: -5_000,
      payeeName: "Savings",
      memo: "",
      categoryName: null,
      cleared: "uncleared",
      externalId: null,
      transferAccountName: "Savings",
      splits: [],
    };
    const inbound: ImportRow = {
      ...outbound,
      amountMinor: 5_000,
      payeeName: "Checking",
      transferAccountName: "Checking",
    };

    expect(transferDirection(outbound, "Checking")).toBe("outbound");
    expect(transferDirection(inbound, "Savings")).toBe("inbound");
    expect(transferDirection(inbound, "Checking")).toBe("other-leg");
    expect(transferDirection({ ...outbound, transferAccountName: null }, "Checking")).toBeNull();
  });
});

describe("dedupe", () => {
  it("should propose a near match with the same amount", () => {
    const existing = [
      {
        id: "txn_1",
        accountId: "acct_1",
        date: "2026-01-05",
        payeeName: "Shop Inc",
        amountMinor: -1234,
        parentId: null,
      },
    ];
    const candidates = findDuplicateCandidates(
      existing as never,
      {
        date: "2026-01-06",
        amountMinor: -1234,
        payeeName: "SHOP, INC.",
        memo: "",
        categoryName: null,
        cleared: "uncleared",
        externalId: null,
        transferAccountName: null,
        splits: [],
      },
      "acct_1",
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.transactionId).toBe("txn_1");
  });

  it("should let a similar payee carry a match two days out", () => {
    const existing = [
      {
        id: "txn_1",
        accountId: "acct_1",
        date: "2026-01-05",
        payeeName: "Market Cafe Downtown",
        amountMinor: -1234,
        parentId: null,
      },
    ];
    const row: ImportRow = {
      date: "2026-01-03",
      amountMinor: -1234,
      payeeName: "Market Cafe",
      memo: "",
      categoryName: null,
      cleared: "uncleared",
      externalId: null,
      transferAccountName: null,
      splits: [],
    };

    // Two days apart scores below the threshold on date and amount alone; the
    // shared payee tokens are what carry it over.
    const candidates = findDuplicateCandidates(existing as never, row, "acct_1");
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.reasons).toContain("similar payee");
    expect(candidates[0]?.score).toBeGreaterThanOrEqual(0.6);

    // The same date and amount with an unrelated payee has to stay out.
    expect(
      findDuplicateCandidates(existing as never, { ...row, payeeName: "Hardware Store" }, "acct_1"),
    ).toHaveLength(0);
  });

  it("should ignore a different amount", () => {
    const existing = [
      {
        id: "txn_1",
        accountId: "acct_1",
        date: "2026-01-05",
        payeeName: "Shop Inc",
        amountMinor: -1200,
        parentId: null,
      },
    ];
    const candidates = findDuplicateCandidates(
      existing as never,
      {
        date: "2026-01-05",
        amountMinor: -1234,
        payeeName: "Shop Inc",
        memo: "",
        categoryName: null,
        cleared: "uncleared",
        externalId: null,
        transferAccountName: null,
        splits: [],
      },
      "acct_1",
    );
    expect(candidates).toHaveLength(0);
  });

  it("should treat a matching import id as an exact duplicate", () => {
    const existing = [
      {
        id: "txn_1",
        accountId: "acct_1",
        date: "2025-12-31",
        payeeName: "Completely Different",
        amountMinor: 999,
        parentId: null,
        imported: {
          source: "qif",
          externalId: "REF-42",
          importedAt: "2026-01-01T12:00:00.000Z",
          originalPayee: "Shop Inc",
        },
      },
    ];
    const candidates = findDuplicateCandidates(
      existing as never,
      {
        date: "2026-01-06",
        amountMinor: -1234,
        payeeName: "SHOP, INC.",
        memo: "",
        categoryName: null,
        cleared: "uncleared",
        externalId: "REF-42",
        transferAccountName: null,
        splits: [],
      },
      "acct_1",
    );
    expect(candidates).toEqual([{ transactionId: "txn_1", score: 1, reasons: ["same import id"] }]);
  });
});

describe("dedupe properties", () => {
  it.prop(
    "importing the same batch twice adds nothing the second time",
    {
      payee: Schema.String,
      amount: Schema.Int.check(
        Schema.isBetween({ minimum: 1, maximum: 1_000_000 }),
      ),
    },
    ({ payee, amount }) => {
      const doc = BudgetDocument.create({
        name: "Import",
        now: new Date("2026-01-01T00:00:00.000Z"),
      });
      const account = doc.createAccount({
        name: "Checking",
        type: "checking",
        startingBalanceMinor: 0,
      });
      const rows: ImportRow[] = [
        {
          date: "2026-01-05",
          amountMinor: amount,
          payeeName: payee,
          memo: "",
          categoryName: null,
          cleared: "uncleared",
          externalId: null,
          transferAccountName: null,
          splits: [],
        },
        {
          date: "2026-01-06",
          amountMinor: amount + 1,
          payeeName: "Market",
          memo: "",
          categoryName: null,
          cleared: "uncleared",
          externalId: null,
          transferAccountName: null,
          splits: [],
        },
      ];

      // The real import path: ask the document's own transaction list whether a
      // row is already there, then create only the rows it does not know.
      const importOnce = (): number => {
        let added = 0;
        for (const row of rows) {
          const candidates = findDuplicateCandidates(
            doc.getSnapshot().transactions,
            row,
            account.id,
          );
          if (candidates.length > 0) continue;
          doc.createTransaction({
            accountId: account.id,
            date: row.date,
            amountMinor: row.amountMinor,
            payeeName: row.payeeName,
            memo: row.memo,
            cleared: row.cleared,
          });
          added += 1;
        }
        return added;
      };

      const first = importOnce();
      const second = importOnce();
      return (
        first === rows.length &&
        second === 0 &&
        doc.getSnapshot().transactions.length === rows.length
      );
    },
  );
});
