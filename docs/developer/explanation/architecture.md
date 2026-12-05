---
audience: developer
---

# Architecture

Suite is one repository of apps. They share packages, a gate and a release process, but they do not
share a process, a document or a trust boundary. This page describes those boundaries; app internals are in the owning `AGENTS.md` and the app's
source.

## Three roles

| Role | Apps | Owns |
| --- | --- | --- |
| Document owner | Canvas, Planner, Budget, Go's domain modules | One document per workspace, its schema and its writes |
| Superapp | Suite Desk (desktop), Suite Go (mobile) | Installing miniapps, rendering their tabs, routing a link, and handing over bytes |
| Service | Suite Desk's relay supervisor; `services/relay` | A transport, a membership log and a persisted room |

The superapp is not a document editor. The superapp opens a signed miniapp in its own origin and session, hands
it bytes, and never parses them; it cannot edit a document. Go mounts a domain module inside its own
window, but the module owns the document.

## The document rule

Every app follows the same rule, under different names:

- One Loro CRDT document per workspace.
- Every write is validated by a Zod schema in the app's document package (`miniapps/canvas/src/graph`,
  `miniapps/planner/pack/src/core`, `miniapps/budget/pack/src/core`).
- UI state may live in Zustand or React state. Document truth never does.
- Components never touch Loro directly; they call a typed accessor or mutation on the document
  object.

The consequence is that a file is the unit of ownership. `.canvas`, `.planner` and `.budget` are
different shapes owned by different apps. The container carries bytes and a name; it does not parse
them.

## Superapp boundaries

Suite Desk and Suite Go enforce the same separation in different places:

- **The superapp is not in the document path.** It verifies a signed miniapp, extracts it under its own data
  directory and opens a renderer on a miniapp-owned origin. The scoped document API carries opaque bytes
  and a miniapp id, never another miniapp's path.
- **The superapp owns only its miniapps.** A miniapp is removed version by version; its documents and files
  live outside the miniapp root and stay until the person removes them. A frozen Flatpak is not the
  superapp's to update: Flatpak owns that deployment.
- **Go never learns a domain.** It routes on what a module declares. There is no
  `if (module.id === "planner")` in Go's shell, and a change that needs one belongs in that domain's
  module.
- **Go never reads a document.** Modules receive a document handle; the container does not know the
  format.

## Sync boundary

The document stays a file the app owns. Suite Sync provides the wire protocol, the membership model
and a server a person runs on a device they control. It never defines an app schema.

- Ids are fingerprints: 64 lower-case hex characters.
- Membership is an MLS group plus signed role records; an invitation is a single-use join capability.
- A device seals one document update into one frame, and the relay numbers, stores and forwards it.
- One active relay per workspace in v1; there is no server-to-server federation.
- The relay stores sealed frames it cannot read, plus the signed metadata it needs to admit them. It
  is loopback by default; a reachable relay serves `wss://` with a self-signed certificate the app
  pins by SHA-256.

## The desktop superapp boundary

Desktop Suite is the superapp plus signed miniapps, with the retired apps' last Flatpaks still installable
beside them. It is
not one application that mounts domain code. [`superapps/desk`](../../../superapps/desk/README.md) is one
Electron app with a `WebContentsView` per miniapp, each in its own custom-protocol origin and session
partition, rendering a signed miniapp instead of launching a separate process. It owns the catalogue,
Home and the Screens manager; Flatpak owns the superapp's own deployment, and the retired apps' last
artifacts stay installable.
Documents and keys stay with the app: the superapp hands over bytes, never parses them, and sync keys
never enter it.

That is the released form after Start's retirement (#314). It is not the same-process mount this
section rejects, because the boundary moves from the OS sandbox to a per-miniapp renderer, origin and
session. [Shipping miniapps](../reference/decisions.md#shipping-miniapps) records the rule.

### Why not one container window

The obvious alternative is one window that mounts every domain in the superapp's process. It loses the
boundaries the suite relies on. One crash takes the superapp and every open domain with it; a renderer
bug can read another app's memory; accessibility is per window and per document, so a container that
draws its own chrome gives the platform one surface instead of each app's; and one release owns every
domain's cadence. Mobile Go accepts a narrower version of this trade because it mounts a miniapp inside
its own window and keeps a document boundary instead of a process boundary. Desktop keeps the process
boundary.

### Why not a superapp agent now

The superapp is not a Flatpak package manager. It verifies and unpacks signed miniapps into its own data
directory, and Flatpak handles the superapp's own deployment. A superapp agent that
managed Flatpak deployments is not built, because no suite surface asks for one after Start's
retirement.

A D-Bus agent remains the alternative if the permission set grows. It would be a second package
manager until it earns its keep: install, update, remove and launch would exist twice, with its own
trust boundary.

### Why not one service owning sync keys

A device-wide sync service that owned membership and group keys would be simpler to implement once,
and it would collapse the sandbox isolation the apps depend on. A process that can open every
workspace's frames is a single compromise of every document. The sync capability keeps the key and
the document in the app; the superapp moves sealed frames and the metadata the threat model already
accepts. Go reserves the same capability for a future superapp.

### What the MiniApp model contributed

The W3C MiniApp work supplied four mechanisms the suite's superapp model uses: a superapp that launches
packaged apps, a manifest that declares what the app is, declared capabilities the superapp enforces,
and a lifecycle that distinguishes a running app from a disposed one. It supplied no W3C compliance
target: the MiniApp Packaging specification is
[retired](https://www.w3.org/standards/history/miniapp-packaging/), so no build is certified against
it. The [Suite superapp specification](../../spec/superapp.md) is the target for the superapp and miniapp
contract; [The miniapp model](./miniapp-model.md) makes the comparison.

The two superapp seams are named rather than implied: [the superapp's decisions](./superapp-decisions.md)
state the miniapp boundary, and [the sync capability](../reference/sync/capability.md)
states the sealed-frame contract.

## Shared packages

Only code used by more than one app belongs in a shared package:

| Package | Used by | Owns |
| --- | --- | --- |
| `@suite/contracts` | Superapp, apps | `suite.app`, deployment, deep-link parsing, contract versioning |
| `@suite/files` | Apps | Envelope mechanics, base64, size limits, backup naming |
| `@suite/document-runtime` | Planner, Budget | Renderer replica with the single `observe` site, and the atomic main-process store |
| `@suite/screens` | Desktop superapp | The `suite.screen` shape, its Loro document and the widget registry; the superapp owns file IO |
| `@suite/desktop` | Desktop apps | Electron security policy: sandbox, context isolation, fuses |
| `@suite/theme` | Desktop apps | Shared theme variables |
| `@suite/ui` | Desktop apps | Menu bar, modal, sync status and other shared chrome |
| `@suite/miniapp` | Desktop superapp, miniapps, Go | Miniapp manifest, capabilities, contributions and Ed25519 verification |
| `@suite/miniapp-runtime` | Miniapps | Miniapp-side service types; no Electron or Node |
| `@suite/superapp-runtime` | Desktop superapp | Scoped miniapp file store, locks, backups and the archive reader |
| `@suite/superapp-policy` | Superapp | Consent tiers, the consent record and its legacy migration, behind injected ports |

Everything else is app-private, even when it is a separate package: `miniapps/canvas/src/graph` is Canvas's,
`miniapps/planner/pack/src/core` is Planner's, `miniapps/budget/pack/src/core` is Budget's, `@suite/budget` is
Budget's desktop miniapp, `@suite/go` is the mobile contract, and `@suite/sync`/`@suite/superapp` belong to
the sync server.

[Repository layout](../reference/repository-layout.md) lists the directories.
