---
audience: user
---

# Budget

Budget is an envelope budget. It records money in whole minor units, so a dollar is 100 and a
yen is 1, and no amount is ever a floating-point number. A budget holds accounts, monthly
envelopes, transactions, rules and reports.

A budget is one `.budget` file in the superapp's document store. Export it for a copy another
machine can import. Budget has no bank sync, no network client and no analytics, so every number
comes from what you enter or import.

## Install

Install **Suite Budget** from the catalogue, or open a `.suiteminiapp` archive as a file. The
miniapp declares two capabilities, `documents` and `files`, and asks for nothing else. The last
`run.suite.budget` Flatpak stays published so an older budget can be exported from it.

Budget opens on Desk and Go. On Go the file picker is the platform picker; on Desk it is the
desktop dialog. A host without a picker can still open a budget, but it cannot import or export
one.

## Your file

The superapp stores the document and owns the lock, the atomic write and the backup. Budget owns
the document's schema and its version. The schema is defined in
[`schema.ts`](../../../miniapps/budget/pack/src/core/schema.ts); an older schema opens through a
migration when you open it, not when you copy it.

The file is not encrypted. Anyone who has the file can read it, so use disk encryption if the
machine is shared. Export a copy before you change machines or uninstall the superapp.

## Import and export

Budget imports CSV and QIF transactions and its own JSON records export. Import a `.budget` file
from another Budget install, or import the plain records JSON, and Budget opens a copy rather than
replacing the budget already in the library.

Export writes a `.budget` file, the records JSON, transactions as CSV, or transactions as QIF. The
`.budget` file is the one to keep for a restore. CSV and QIF carry transactions only; categories,
rules, schedules and assignments stay in the `.budget` or records file.

The import wizard previews rows and flags a duplicate before it writes. A row with the same import
id is an exact duplicate. A near match uses the amount, the date window and the payee name, and
you decide whether to skip it.

## What stays local

Everything. Budget has no account, no server, no telemetry and no network client. The document,
the exports and the import source stay on the device until you move them. Budget itself never
learns a path.

## What Budget refuses to do

Budget does not connect to a bank, fetch prices, convert currencies, or share a budget with
another person. It does not keep a second copy of your data in a local store, and it does not
change a transaction after it is reconciled until you unlock the reconciliation.

It also refuses a file it cannot read. A newer schema, a broken reference or a file that is not a
Budget export is a sentence in the app, not a partial import.

[Back up and restore](../back-up-and-restore.md) covers the export and the backup bundle. The
[Budget README](../../../miniapps/budget/README.md) owns the feature list and the development
commands.
