---
audience: developer
---

# Documentation

Suite is a local-first host for signed packs. Suite Desk runs on the desktop, Suite Go runs on
Android, and the packs provide boards, plans, budgets and the handbook. Documents stay files the
person owns.

## Start here

| If you want to | Read |
| --- | --- |
| Install Suite and open a first document | [Get started](start/README.md) |
| Understand the design system | [Design](design/README.md) |
| Build a pack | [Build a pack](build-a-pack/README.md) |
| Understand the host, sync or a platform | [Host](host/README.md) |
| Build, test, sign or ship | [Operate](operate/README.md) |
| Look up a fact | [Reference](reference/README.md) |

The product definition is [`PRODUCT.md`](../PRODUCT.md). The design contract is
[`DESIGN.md`](../DESIGN.md). The normative pack and host contract is
[`spec/`](spec/README.md).

## Releases

[Channels](operate/channels.md) says what each channel promises.
[`RELEASES.md`](../RELEASES.md) lists the published builds.

## The code explorer

`pnpm docs:dev` starts Suite Help's pack dev server, the offline reader. It shows the file tree, one
narrative per module, and guided tours through the code. Module notes live in `modules/` and tours in
`tours/`. The check path is headless: `docs:check`, `docs:index:check` and `docs:build`.
