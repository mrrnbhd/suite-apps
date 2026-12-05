---
audience: developer
---

# Cross-app interop: fragments, not calls

This page describes how one miniapp could hand something to another without either miniapp naming
the other. It is a proposal addressed to the superapp contract in `superapps/desk` and `@suite/miniapp`;
the work that implements it is a separate decision.

## Five mechanisms, no interchange

A miniapp cannot name another miniapp, and the superapp is the only broker. What a miniapp can do today is
declare an endpoint the superapp may call:

| Mechanism                 | Declared in                                                                | Kinds today                    |
| ------------------------- | -------------------------------------------------------------------------- | ------------------------------ |
| `contributions.commands`  | [`contributions.ts`](../../../packages/miniapp/src/contributions.ts)       | commands                       |
| `contributions.providers` | the same file, [`commandBroker.ts`](../../../superapps/desk/src/commandBroker.ts)            | `commands`, `search`, `scopes` |
| `documents[].projection`  | the manifest, [`reminderProjections.ts`](../../../superapps/desk/src/reminderProjections.ts) | projection                     |
| `manifest.export`         | the manifest, [`exportBundle.ts`](../../../superapps/desk/src/exportBundle.ts)               | export                         |
| `SuiteGoModule.accepts`   | [Go's contract](../reference/go/contract.md)                    | `text`, `url`, `file`          |

Every one of them answers a superapp question about the miniapp's own data. None of them carries a payload
from one miniapp to another, and there is no surface that turns "this is a task" into "which installed
miniapp owns tasks".

Two declarations are already shaped for that job and are simply unresolved: `fileExtensions` and
`deepLinks` in `MiniappContributions` are parsed at [`miniapps.ts:140`](../../../superapps/desk/src/miniapps.ts) and routed
nowhere, and `format: "suite.planner"` names a document format that no superapp surface can resolve to an
owner. Extension routing to the operating system is deliberately dropped
([#314](../reference/decisions.md)); the missing piece is the in-superapp router, not the
declaration.

## The pattern

Define an interchange format, not an API: route by media type rather than miniapp id, let the superapp be
the only dispatcher, and let the person carry the payload.

Four consequences follow, and each one is the point:

- A miniapp never names another miniapp, so there is nothing to couple.
- A miniapp that accepts a type appears in every chooser without the sender changing.
- The receiving miniapp need not be running when the handoff is made.
- A miniapp id becomes an implementation detail of installation, not part of any message.

## One endpoint registry

Collapse the five mechanisms into one declarative table, with `kind` selecting the payload. Each
entry is `{ name, kind, payload schema, capability }`; the superapp invokes, and the miniapp never calls.

| Kind         | The superapp sends                         | The miniapp answers                        | Exists as                    |
| ------------ | -------------------------------------- | --------------------------------------- | ---------------------------- |
| `command`    | `{commandId, scope, arguments}`        | `{ok, message, open?}`                  | `contributions.commands`     |
| `search`     | query and scope                        | opaque handle ids with display metadata | `providers` kind `search`    |
| `scope`      | scope id and limit                     | display rows                            | `providers` kind `scopes`    |
| `projection` | a handle scoped to one document        | display rows                            | `documents[].projection`     |
| `export`     | a save handle scoped to relative paths | files                                   | `manifest.export`            |
| `accept`     | a fragment                             | `{ok, message, open?}`                  | Go's `capture` and `accepts` |
| `triggers`   | nothing; the miniapp raises one           | a fragment                              | reserved by this note        |

The shape is the OSGi service registry rather than a platform JSBridge: a consumer binds to an
interface and the registry resolves a provider. The manifest already enforces the right rule —
"a provider the manifest does not list is refused, not called" (`contributions.ts:14`).

## The Suite Fragment

One envelope is the only thing that crosses between miniapps:

| Field           | Purpose                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `format`        | Always `suite.fragment`; the envelope is not negotiable                                                      |
| `mediaType`     | What the fragment is, such as `application/vnd.suite.task+json`; this is what the superapp routes on             |
| `formatVersion` | Additive versioning, as in [`workspaceFile.ts`](../../../miniapps/planner/pack/src/core/file/workspaceFile.ts) |
| `fragmentId`    | Stable identity so a receiver can dedupe a thing sent twice                                                  |
| `provenance`    | Display text such as `from Canvas, Board 3`; it has no resolvable reference                                  |
| `body`          | The miniapp's own bytes, which the superapp never parses                                                            |

`provenance` is the compromise that makes a handoff feel integrated without creating a link back: it
tells the person where the thing came from and gives the receiver nothing it can dereference. A
document id, a path, a handle or an authority token in `body` or `provenance` would turn a handoff
into a coupling, so neither carries one. The superapp bounds the envelope the way it bounds a document
([`documents.ts`](../../../superapps/desk/src/documents.ts) caps a payload at 64 MiB).

## Resolution has three answers

A media type resolves to an owner, and the third answer is not an error:

| Answer              | Meaning                           | What the person sees       |
| ------------------- | --------------------------------- | -------------------------- |
| `ok`                | Exactly one miniapp accepts the type | The miniapp's capture surface |
| `no-capable-module` | Nothing accepts it                | A sentence naming the type |
| `ambiguous`         | More than one accepts it          | A chooser                  |

Go already implements this in [`registry.ts:121`](../../../superapps/go/src/contract/registry.ts), and its
comment on line 38 records why `ambiguous` is a failure rather than a first-in-wins: "silently
preferring the first registered module is how a share to the wrong domain becomes a bug nobody can
reproduce". The same rule belongs in the superapp.

## Access is a handle

A document id is not a capability. `documents.open(id)` returns bytes, because the document bridge
carries an id plus bytes and nothing else. Where a miniapp must reach a thing the person chose, the
pattern is already written in [`preload/miniapp.cjs`](../../../superapps/desk/src/preload/miniapp.cjs): `files.pickOpen`
returns a token kept in a `WeakMap`, so "the miniapp can call, but it cannot read the token out, copy it,
or mint a handle of its own" (line 33). Any future shared document (S11.4) takes that shape rather
than an id lookup.

## The person transports the payload

The fragment is a real clipboard and drag media type, not only an internal envelope. Copying a card
and pasting it into another miniapp uses no superapp call at all; dragging one onto another tab carries the
same fragment through `webContents.startDrag`, with the superapp resolving the drop target. Interop then
works with a miniapp closed, during a superapp upgrade, across the Flatpak boundary, and out to another
application entirely.

## An exchange is finite

One fragment in, or one row out. That single constraint is what keeps a superapp from becoming a
message mesh, and these are the shapes that break it:

- a subscription or a callback between miniapps;
- a document two miniapps may write;
- an event bus addressed by string topic;
- a synchronous getter that requires another miniapp to be running;
- a miniapp id, document id or path anywhere in a payload.

An interaction that needs any of them is not interop. It is one miniapp, or it is a flow of declared
steps the superapp runs.

## Suite Flow as declared rules

An automation app is the likeliest source of knots in this design: a runtime that observes one app
and calls another needs to read content to decide when to fire, and it becomes a second policy engine
that can disagree with the superapp's dispatcher. Both failures are already named — S11.3 forbids
indexing content, and `docs/developer/reference/decisions.md` records the anti-pattern: "If two copies of a
policy can disagree, the boundary is wrong."

The version that fits is a rule editor, not a runtime. A rule is a declaration the superapp evaluates:

- **Triggers** are the reserved `triggers` kind. A miniapp raises one at save time with a fragment it
  authored, and the superapp also knows document lifecycle from
  [`documents.ts`](../../../superapps/desk/src/documents.ts) and [`library.ts`](../../../superapps/desk/src/library.ts) without parsing
  anything.
- **Conditions** are evaluated over the fragment and declared metadata.
- **Actions** are the same endpoint registry above, so a rule needs no privilege an ordinary miniapp
  lacks and keeps working with the flow editor closed.

The Atlassian comparison holds for links and stops at previews: `suite://` resolves locally, so a
link across apps is cheap, while an unfurl needs content the superapp may not read. A preview can show
declared metadata and nothing else.

## The spec already leaves room

S11.3 permits an opt-in metadata index of title, miniapp and modified time and forbids content. S11.4
permits a user-granted shared space with scoped, revocable handles. S11.5 defers platform data APIs
that let miniapps query each other. This note uses the shape S11.4 describes and stays out of S11.5,
which is why it needs no new clause and no capability change.

## What is being asked

1. Record that cross-app routing resolves by media type, not by miniapp id.
2. Reserve `accept` and `triggers` as endpoint kinds, so the Command Surface and any future flow
   editor share one registry.
3. Keep S11.3 intact: no superapp index of document content, and no handle that is just an id.
