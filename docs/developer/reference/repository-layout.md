---
audience: developer
---

# Repository layout

One pnpm workspace at the root. Superapps under `superapps/`, miniapp source under `miniapps/`, the relay under
`services/`, the design studio under `studio/`, shared packages under `packages/`, and one lockfile for all of them. Every frozen shell
has retired.

```
superapps/
  desk/         @suite/desk superapp: one window, sandboxed miniapps, space document
  go/           @suite/go mobile container; src/contract module contract; docs
miniapps/
  canvas/       @suite/canvas: renderer, miniapp prelude and bridge, handbook and app version
  canvas/src/graph/            Canvas schema and document layer
  canvas/src/import-obsidian/  Canvas import
  planner/      @suite/planner: planner miniapp source, core document layer, app version and icon
  budget/       @suite/budget: budget miniapp source and core document layer
  help/         @suite/help: renderer, docs generator, miniapp source and app version
services/
  relay/        @suite/sync-server; src/relay-store is the relay implementation; deploy and docs
studio/         @suite/studio: dev-only Vite surface for Live iteration; source-aliased, no CSP
packages/       miniapp, miniapp-runtime, superapp-runtime, sync, theme, ui
docs/           Cross-cutting documentation
packaging/      Flatpak manifests
scripts/        gate.mjs, flatpak.mjs, ci/, docs-check.mjs
```

`miniapps/help/pack/src/renderer` renders `docs/` as the handbook and the developer reference. It is
offline, ships as a signed miniapp, and never owns a documentation fact: `docs/` is the source of
truth.

`pnpm-workspace.yaml` includes `superapps/*`, `miniapps/*`, `services/*`, `services/*/*`,
`packages/*`, `site` and `studio`. It also owns the overrides, patches and build permissions the
apps need.

## Packages

| Package | Directory | Owner |
| --- | --- | --- |
| `@suite/canvas` | `miniapps/canvas` | Canvas renderer, graph, importer, miniapp build, handbook and app version |
| `@suite/planner` | `miniapps/planner` | Planner miniapp build, core document layer and app version |
| `@suite/budget` | `miniapps/budget` | Budget miniapp build, core document layer and app version |
| `@suite/help` | `miniapps/help` | Help renderer, docs generator, miniapp build and app version |
| `@suite/sync-server` | `services/relay` | Relay CLI, sealed-frame store and ordering, deploy and docs |
| `@suite/sync` | `packages/sync` | MLS, frames, contacts, friend codes and relay protocol |
| `@suite/go` | `superapps/go` | Go container and its `src/contract` module contract |
| `@suite/desk` | `superapps/desk` | Desktop superapp |
| `@suite/miniapp` | `packages/miniapp` | Miniapp manifest, signature, capabilities, widgets, screens and commands |
| `@suite/superapp-runtime` | `packages/superapp-runtime` | Superapp documents, files, store, policy and archive |
| `@suite/miniapp-runtime` | `packages/miniapp-runtime` | Miniapp bridge, services, document replica and lifecycle |
| `@suite/theme` | `packages/theme` | Shared theme variables |
| `@suite/ui` | `packages/ui` | Shared chrome |
| `@suite/studio` | `studio` | Dev-only Vite surface for Live iteration; never shipped |

The Command Surface vocabulary is in `packages/miniapp/src/contracts/commands.ts`: the provider declaration
(`{kind, entry, scopes?}`), the command entry, and the request/response shapes. `@suite/miniapp` parses
the manifest half; `superapps/desk/src/commandSurface.ts` and `commandBroker.ts` own discovery, ranking,
consent and the session caches; `superapps/desk/src/commandInvocation.ts` is the separate scoped channel;
and `miniapps/planner/pack/src/provider.ts` is the first provider. Go's half is still #227.

## App-private and shared

An app's private code lives in its `src/`: `miniapps/canvas/src/graph` and
`miniapps/canvas/src/import-obsidian` are Canvas's, and Budget's and Planner's cores live under
their miniapp's `src/core`. Only `@suite/miniapp`, `@suite/sync`, `@suite/superapp-runtime`,
`@suite/miniapp-runtime`, `@suite/ui` and `@suite/theme` are shared; they live at the root.

## Two names that look alike

`@suite/superapp-runtime` is the shared superapp policy and document package. Suite Desk is the only
Electron superapp left; the miniapps render in its sandboxed views.
