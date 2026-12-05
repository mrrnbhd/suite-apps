---
audience: user
---

# Miniapps

A miniapp is a signed app for one job. The superapp checks who made it and that every file is the one
they signed before it runs, gives it its own space, and lets it do only what it asks for. A miniapp
draws its own content; the superapp owns the window chrome and carries your files without reading
them.

| Miniapp | What it is for | Document |
| --- | --- | --- |
| [Canvas](./canvas.md) | Boards of cards, with a reader | `.canvas` |
| [Planner](./planner.md) | Days, tasks and capture | `workspace.planner` |
| [Budget](./budget.md) | Envelopes, accounts and reports | `.budget` |
| [Help](./help.md) | This handbook and the developer reference | read-only |
| [Chat](./chat.md) | A text conversation, group-ready | `suite.chat.conversation` |

Install and remove a miniapp from the superapp's catalogue, or open a `.suiteminiapp` file directly.
Removing a miniapp leaves its documents and files on disk until you remove them.

The [miniapp model](../../developer/explanation/miniapp-model.md) explains what Suite borrows from
the W3C MiniApp work and where it differs. The normative contract is the
[superapp specification](../../spec/superapp.md).
