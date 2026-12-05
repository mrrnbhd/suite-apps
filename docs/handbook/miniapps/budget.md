---
audience: user
---

# Budget

Budget is an envelope budget. Money is recorded in whole minor units, never a floating-point
amount. A budget holds accounts, monthly budgets, transactions, rules and reports.

- **Document:** a `.budget` file. The miniapp keeps it in the superapp's document store; export a
  `.budget` file for a copy that another machine can import.
- **No network:** Budget has no bank sync, no network client and no analytics. Every number comes
  from what you enter or import.
- **Export:** CSV, QIF, native JSON or another `.budget`.

## Get started

1. Install **Suite Budget** from the catalogue.
2. Create a budget and add an account.
3. Fund a monthly envelope, then record or import a transaction.

The last `run.suite.budget` Flatpak stays published so an existing budget can be exported from it.
Import that `.budget` file in the miniapp.

[Back up and restore](../back-up-and-restore.md) covers the export and the backup bundle. The
[Budget README](../../../miniapps/budget/README.md) owns the feature list and the development
commands.
