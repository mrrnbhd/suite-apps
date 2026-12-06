---
audience: user
---

# Help

Help is the offline reader for this repository's documentation. It opens the user handbook and the
developer documentation from the same files, with full-text search. It reads; it never edits a
document or the docs tree.

Help owns no document. Everything under `docs/` is copied into the miniapp at build time, and the
reader shows the pages whose frontmatter names each section.

Install **Suite Help** from the catalogue. The last `run.suite.help` Flatpak stays published for
anyone who already has it.

The [Help reader reference](../../developer/reference/help-reader.md) owns how the pages are
generated and how to run the reader locally.
