---
audience: developer
---

# Documentation

Suite is a local-first superapp for signed miniapps. Suite Desk runs on the desktop, Suite Go runs on
Android, and a miniapp provides one job. Documents stay files the person owns.

The documentation has three sections:

| Section | Reader | Starts at |
| --- | --- | --- |
| Handbook | A person using Suite | [Handbook](handbook/README.md) |
| Developer | A person changing Suite | [Developer documentation](developer/README.md) |
| Specification | A person implementing or reviewing the contract | [Specification](spec/README.md) |

The product definition is [`PRODUCT.md`](../PRODUCT.md). The design contract is
[`DESIGN.md`](../DESIGN.md). The normative superapp and miniapp contract is
[`spec/`](spec/README.md).

## Releases

[Channels](developer/reference/channels.md) says what each channel promises.
[`RELEASES.md`](../RELEASES.md) lists the published builds.

## The reader

`pnpm docs:dev` starts Suite Help's dev server, the offline reader. It shows the handbook and the
developer documentation from these files, plus a code explorer. The check path is headless:
`docs:check`, `docs:index:check` and `docs:build`.
