# Suite Budget

**A local-first envelope budget.** Give every dollar a job, import transactions from your bank's CSV,
and keep the ledger in a file you own. Budget runs as a signed miniapp inside Suite Desk; it opens
without a network and has no account, no server and no telemetry.

Budget is the money app in the Suite family, alongside Canvas, Planner and Help. The miniapp's source,
build and version live here; the renderer is under [`pack/src/renderer`](pack/src/renderer), the
schema and document layer under [`pack/src/core`](pack/src/core), and the build notes in
[`pack/README.md`](pack/README.md).

## What it does

- **Envelopes, not forecasts.** Only money that exists in on-budget accounts can be assigned.
  Positive Available carries forward; a negative envelope is shown, closed at the month boundary,
  and deducted from the next month's Ready to Assign.
- **Credit cards are accounts.** A card is an on-budget account with a negative balance. There is no
  hidden payment category and no automatic money movement.
- **A real register.** Splits, transfers, payees, memos, flags, cleared and reconciled rows. A
  transfer is a pair of linked records; a split is a parent with child records.
- **Nothing is trapped.** Export a `.budget` file, plain JSON records, transactions as CSV, or QIF.
  Import CSV, QIF, native JSON, or another `.budget`.
- **Offline by design.** No network client, no updater, no analytics. Bank sync is deliberately
  absent.

## Your file

Budgets live in the superapp's document store, scoped to this miniapp. A `.budget` file is JSON containing
a base64 Loro snapshot and its format and schema versions; it is readable by anyone who has the
file, so use OS disk encryption. Import and export go through the host's file picker. Import decodes
the file and refuses one it cannot read, leaving the source file untouched.

The retired Electron app kept documents in `~/Documents/Suite/Budget`, with seven daily backups under
`.backups/`. To move one, export a `.budget` there and import it here. The last
`run.suite.budget` Flatpak stays published; no new Flatpak build is made.

## Install and check

```sh
pnpm budget:miniapp                 # build and sign the archive
node scripts/gate.mjs --only budget
```

Install **Suite Budget** from the Desk catalogue, or open the archive as a `.suiteminiapp` file. The
readiness evidence, including the headless primary path and what a person still has to check by hand,
is in [Miniapp readiness](../../docs/developer/how-to/miniapp-readiness.md). Where Budget stands against the product
promise is in [Status](../../docs/developer/reference/status.md).

## Security

The miniapp declares `documents` and `files` and nothing else; the host owns the boundary. Report a
vulnerability privately through the root [SECURITY.md](../../SECURITY.md). Budget makes no network
calls and does not encrypt the budget file.

## Licence

MIT, © Suite contributors.
