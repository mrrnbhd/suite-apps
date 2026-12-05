---
audience: developer
---

# Repository layout

One pnpm workspace at the root. Hosts under `superapps/`, pack source under `miniapps/`, the relay under
`services/`, shared packages under `packages/`, and one lockfile for all of them. Every frozen shell
has retired.

```
superapps/
  desk/         @suite/desk host: one window, sandboxed packs, space document
  go/           @suite/go mobile container; src/contract module contract; docs
miniapps/
  canvas/       @suite/canvas: renderer, pack prelude and bridge, handbook and app version
  canvas/src/graph/            Canvas schema and document layer
  canvas/src/import-obsidian/  Canvas import
  planner/      @suite/planner: planner pack source, core document layer, app version and icon
  budget/       @suite/budget: budget pack source and core document layer
  help/         @suite/help: renderer, docs generator, pack source and app version
services/
  relay/        @suite/sync-server; packages/protocol, packages/host; app, deploy, docs
packages/       contracts, files, document-runtime, screens, desktop, theme, ui,
                pack, pack-runtime, pack-host, host-policy, sync-desktop
docs/           Cross-cutting documentation
packaging/      Flatpak manifests
scripts/        gate.mjs, flatpak.mjs, ci/, docs-check.mjs
```

`miniapps/help/pack/src/renderer` renders the explorer over `docs/modules/`, `docs/tours/` and the
generated index, and renders `docs/` as the handbook. It is offline, ships as a signed pack, and
never owns a documentation fact: the code and `docs/` are the source of truth.

`pnpm-workspace.yaml` includes `superapps/*`, `miniapps/*`, `services/*`, `services/*/*`,
`services/*/packages/*` and `packages/*`. It
also owns the overrides, patches and build permissions the apps need.

## Packages

| Package | Directory | Owner |
| --- | --- | --- |
| `@suite/canvas` | `miniapps/canvas` | Canvas renderer, graph, importer, pack build, handbook and app version |
| `@suite/planner` | `miniapps/planner` | Planner pack build, core document layer and app version |
| `@suite/budget` | `miniapps/budget` | Budget pack build, core document layer and app version |
| `@suite/help` | `miniapps/help` | Help renderer, docs generator, pack build and app version |
| `@suite/sync-server` | `services/relay` | Sync server |
| `@suite/sync-app` | `services/relay/app` | The retired relay app the last `run.suite.sync` build packaged |
| `@suite/sync` | `services/relay/packages/protocol` | Sync protocol |
| `@suite/host` | `services/relay/packages/host` | Sync host |
| `@suite/go` | `superapps/go` | Go container and its `src/contract` module contract |
| `@suite/desk` | `superapps/desk` | Desktop host |
| `@suite/contracts` | `packages/contracts` | Shared app, deployment and Command Surface contracts |
| `@suite/files` | `packages/files` | Shared file envelopes |
| `@suite/document-runtime` | `packages/document-runtime` | Shared document replica and atomic store |
| `@suite/sync-desktop` | `packages/sync-desktop` | Shared sync mechanics for Canvas and Planner |
| `@suite/screens` | `packages/screens` | Shared Screens contract: `suite.screen` shape, Loro document and widget registry |
| `@suite/desktop` | `packages/desktop` | Shared Electron policy |
| `@suite/theme` | `packages/theme` | Shared theme variables |
| `@suite/ui` | `packages/ui` | Shared chrome |
| `@suite/pack` | `packages/pack` | Pack manifest, capabilities, contributions and signature |
| `@suite/pack-runtime` | `packages/pack-runtime` | Pack-side service types |
| `@suite/pack-host` | `packages/pack-host` | Scoped pack file store, locks and backups |
| `@suite/host-policy` | `packages/host-policy` | Shared consent policy for Desk and Go |

The Command Surface vocabulary is in `packages/contracts/src/commands.ts`: the provider declaration
(`{kind, entry, scopes?}`), the command entry, and the request/response shapes. `@suite/pack` parses
the manifest half; `superapps/desk/src/commandSurface.ts` and `commandBroker.ts` own discovery, ranking,
consent and the session caches; `superapps/desk/src/commandInvocation.ts` is the separate scoped channel;
and `miniapps/planner/pack/src/provider.ts` is the first provider. Go's half is still #227.

## App-private and shared

An app's private code lives in its `src/`: `miniapps/canvas/src/graph` and
`miniapps/canvas/src/import-obsidian` are Canvas's, and Budget's and Planner's cores live under
their pack's `src/core`. Only `@suite/contracts`, `@suite/files`, `@suite/document-runtime`,
`@suite/screens`, `@suite/desktop`, `@suite/theme`, `@suite/ui`, `@suite/pack`,
`@suite/pack-runtime`, `@suite/pack-host`, `@suite/host-policy` and `@suite/sync-desktop` are
shared; they live at the root.

## Two names that look alike

`@suite/desktop` is the shared Electron policy package. The host, Suite Desk, is the only Electron
app left; the packs render in its sandboxed views.
