---
audience: user
---

# Help

Help is the offline reader for this repository's documentation. It opens the handbook and the
developer reference from the same files, with full-text search and the code explorer. Help reads; it
never edits a document or the docs tree.

Help owns no document and is read-only. It carries everything under `docs/`, copied into the
miniapp at build time, and its code explorer indexes files, modules and declarations.

Install **Suite Help** from the catalogue. The last `run.suite.help` Flatpak stays published for
anyone who already has it.

The [Help reader reference](../../developer/reference/help-reader.md) owns how the pages are
generated and how to run the reader locally.
