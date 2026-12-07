---
audience: developer
---

# Miniapp readiness

Every miniapp makes one claim: it builds, installs, launches and does its primary job. This page records
the headless half of that claim and the part a person still has to do. The source layout and the
shape check are [Miniapp authoring](../reference/miniapp-authoring.md); the window proof for the desktop superapp is
[Desktop Proof of Changes](./proof-of-changes.md).

```sh
mise exec -- node scripts/miniapp-readiness.mjs
```

The command is on-demand, like `proof-of-changes`: it builds all four miniapps, compiles the superapp,
installs each archive and runs each miniapp's tests. `--no-build` reuses the archives a previous run
wrote; `--json` prints the structured result. The command writes `.dev/pack-readiness/summary.json`
and its per-app test reports under `.dev/pack-readiness/tests/`.

The gate runs the artifact half for every pack row (Chat, Help, Canvas, Planner and Budget) after that
row's own checks pass, so a green pull request names the bytes it would ship. Readiness adds the
primary-path and phone suites on top; it is not a second gate.

## The gate's throwaway key

A CI runner has no `~/.config/suite/keys/miniapp-key`. The gate therefore generates one Ed25519 key
pair per run, passes the private half in `SUITE_MINIAPP_KEY` rather than argv, signs each pack with the
builders' explicit `--gate-proof <public-key>` flag, and verifies and installs with the matching public
half. That flag requires an explicit key source (`--key` or `SUITE_MINIAPP_KEY`) and is refused by every
normal build path; the release path still signs against `SUITE_MINIAPP_PUBLIC_KEY` in
`packages/miniapp/src/pinnedKey.ts`, and the pin does not change.
The archive is throwaway and is never published.

## What one run proves

1. **The signed artifact.** The app's own builder writes
   `miniapps/<app>/.dev/<id>-<version>.suiteminiapp` and its `.sha256` sidecar. The command reads the
   archive, checks the sidecar digest, verifies the Ed25519 signature against
   `SUITE_MINIAPP_PUBLIC_KEY`, verifies every payload hash, and checks the entry's launch metadata: a
   CSP that names `default-src 'self'` and `connect-src 'self'`, and a module script.
2. **Installability.** It installs the archive through `superapps/desk/src/installedMiniapps.ts` into a
   temporary Desk data root, checks `<root>/<id>/<version>/`, the installed manifest, every file hash,
   the installed capabilities and contributions, then removes the version and scans the root again.
3. **The primary path.** It runs the miniapp's own suite that mounts the miniapp the way the superapp does:
   Budget, Planner and Canvas open/create, edit, save, export and re-import; Help opens the reader,
   searches the handbook and renders an article.
4. **The phone smoke.** It runs each miniapp's automated phone-layout tests where they exist. Those
   are jsdom tests: they prove the layout and the named controls, not a 44px measurement or a
   TalkBack pass on a device. Canvas has no automated phone-layout test, so its matrix row says so
   rather than claiming a pass.

A clean root after removal means no miniapp version and no failed scan; the superapp keeps
`<root>/<id>/publisher.json` as the identity record, which is by design and is ignored when the id
has no versions.

## The matrix

The command prints one row per app. A run looks like this; `<version>` is whatever the source
manifest currently says, so the manifest stays the one home for the number. `Capabilities` is the
signed manifest's required list; `Optional / conditional` is its `optionalCapabilities` list. An
optional capability is not a question mark on the required list: it is a declared extra that the
superapp may or may not serve, and it never blocks install.

```text
| App | Version | Capabilities | Optional / conditional | Contributions | Files | Signature | Shape | Launch metadata | Install/remove | Primary path | Phone smoke |
| budget | <version> | documents, files | none | none | 6 | ok | ok | ok | ok | ok (1 file, 1/1 tests) | ok (1 file, 6/6 tests) |
| planner | <version> | documents, files, notifications, recents | relay, commands | commands:3, providers:2 | 18 | ok | ok | ok | ok | ok (1 file, 1/1 tests) | ok (5 files, 55/55 tests) |
| canvas | <version> | documents, files, recents | relay | none | 465 | ok | ok | ok | ok | ok (1 file, 1/1 tests) | no automated phone test; CSS-only, needs the #358 pass |
| help | <version> | none | none | none | 547 | ok | ok | ok | ok | ok (2 files, 8/8 tests) | ok (1 file, 2/2 tests) |
```

The file counts are build facts and change with the source. They are here to show that an archive
carries its whole payload, not only an entry page.

## Per app

### Budget

| Fact | Evidence |
| --- | --- |
| Artifact | `miniapps/budget/.dev/budget-<version>.suiteminiapp`, built by `pnpm budget:miniapp`; version from [its manifest](../../../miniapps/budget/pack/miniapp.json) |
| Signature | `SUITE_MINIAPP_PUBLIC_KEY`, `.sha256` sidecar and every payload hash |
| Launch metadata | The entry has a CSP naming `default-src 'self'` and `connect-src 'self'` and a module script; this is not a rendered window |
| Install/remove | Desk's verified path; installed tree, manifest and hashes checked; removal leaves no version and a clean scan |
| Primary path | [`miniapps/budget/pack/src/Render.test.tsx`](../../../miniapps/budget/pack/src/Render.test.tsx): a budget opens through the launcher, an edit is flushed, the export is a `.budget` file and the re-import carries the edit |
| Export/import | The miniapp writes the superapp picker's `.budget` file and re-imports it as a second document |
| Phone smoke | [`miniapps/budget/pack/src/renderer/app/Shell.test.tsx`](../../../miniapps/budget/pack/src/renderer/app/Shell.test.tsx): the phone bar changes views and opens the tools sheet |
| Intentionally absent | No network or sync; `reveal` is a notice; no commands, notifications or recents capability |
| #358 still owns | Install the release archive into a real Desk root, launch it, create and assign a category, enter a transaction, export and re-import it, and do the 44px/TalkBack pass on a phone |

### Planner

| Fact | Evidence |
| --- | --- |
| Artifact | `miniapps/planner/.dev/planner-<version>.suiteminiapp`, built by `pnpm planner:miniapp`; version from [its manifest](../../../miniapps/planner/pack/miniapp.json) |
| Signature | `SUITE_MINIAPP_PUBLIC_KEY`, `.sha256` sidecar and every payload hash |
| Launch metadata | The entry has a CSP naming `default-src 'self'` and `connect-src 'self'` and a module script; this is not a rendered window |
| Install/remove | Desk's verified path; the installed view carries the optional `relay` and `commands` capabilities and the command/scope providers |
| Primary path | [`miniapps/planner/pack/src/PackRender.test.tsx`](../../../miniapps/planner/pack/src/PackRender.test.tsx): the miniapp boots from the superapp, writes a task and a day page, then re-imports its own export |
| Export/import | The miniapp writes a `.planner` workspace file and re-imports the same content |
| Phone smoke | `Shell`, `DayView`, `InboxView`, `TaskDetail` and `WeekView` tests under [`miniapps/planner/pack/src/renderer/`](../../../miniapps/planner/pack/src/renderer/): drawer, thumb targets and controls that stay visible at phone width |
| Intentionally absent | No bundled relay server: sync runs in the miniapp over the superapp's relay, with keys, contacts and cursors in the miniapp's own files, and a superapp without relay reports it refused. `relay` and `commands` are optional, so a superapp without them still installs |
| #358 still owns | Install the release archive, launch it, capture and edit a task, open the Command Surface, export and re-import, accept or deny a reminder, and do the 44px/TalkBack pass |

### Canvas

| Fact | Evidence |
| --- | --- |
| Artifact | `miniapps/canvas/.dev/canvas-<version>.suiteminiapp`, built by `pnpm canvas:miniapp`; version from [its manifest](../../../miniapps/canvas/pack/miniapp.json) |
| Signature | `SUITE_MINIAPP_PUBLIC_KEY`, `.sha256` sidecar and every payload hash |
| Launch metadata | The entry has a CSP naming `default-src 'self'` and `connect-src 'self'` and a module script; this is not a rendered window |
| Install/remove | Desk's verified path; the installed view keeps the optional `relay` capability |
| Primary path | [`miniapps/canvas/pack/src/PackRender.test.tsx`](../../../miniapps/canvas/pack/src/PackRender.test.tsx): a board opens from the superapp envelope, an edit reaches the document, the `.canvas` export re-imports with the same card |
| Export/import | The whole canvas export envelope, images included, crosses the superapp unchanged |
| Phone smoke | No automated phone test; the mobile layout is CSS-only and needs the #358 pass |
| Intentionally absent | No bundled relay server: collaboration runs in the miniapp over the superapp's relay, and a superapp without relay shows the local-only state. `relay` is optional; there is no automated phone-layout test |
| #358 still owns | Install the release archive, launch it, create a board and card, add an image, export and re-import, and test the CSS-only phone layout on a real device |

### Help

| Fact | Evidence |
| --- | --- |
| Artifact | `miniapps/help/.dev/help-<version>.suiteminiapp`, built by `pnpm help:miniapp`; version from [its manifest](../../../miniapps/help/pack/miniapp.json) |
| Signature | `SUITE_MINIAPP_PUBLIC_KEY`, `.sha256` sidecar and every payload hash |
| Launch metadata | The entry has a CSP naming `default-src 'self'` and `connect-src 'self'` and a module script; this is not a rendered window |
| Install/remove | Desk's verified path; the archive carries the audience index and compiled handbook pages |
| Primary path | [`Handbook.test.tsx`](../../../miniapps/help/pack/src/Handbook.test.tsx): the reader renders a page from each section, searches the handbook and renders an article |
| Export/import | Not applicable: Help is read-only and has no document or export path |
| Phone smoke | [`Handbook.test.tsx`](../../../miniapps/help/pack/src/Handbook.test.tsx) "keeps Help's own drawer at phone width": the navigator opens as Help's drawer and closes without leaving the document |
| Intentionally absent | No capabilities, no document, no editing and no network |
| #358 still owns | Install the release archive, launch it, search the handbook, cross to the developer documentation and read a page offline, then do the drawer/TalkBack pass on a phone |

## The `@proof` matrix

The desktop proof runner covers the desktop superapp, not the installed miniapp entry. Canvas, Planner,
Budget and Help are retired from the matrix with their shells; their primary paths are the headless
miniapp tests above, and a person's window pass remains #358. Canvas's 49 shell e2e specs were deleted
with its shell, so its screenshots and trace from a real Electron run are gone too. On a superapp with no
display, the documented fallback launches Electron with `--ozone-platform=headless` and does not open
a window. The shell build is required; `--no-build` only works after a build.

| Row | Result | Why |
| --- | --- | --- |
| `desk` | passed | Opens Home, creates a Focus Screen and switches to it |

The pass row proves the shared renderer source in a real Electron process. It does not prove an
installed archive: only a miniapp's own suite and a person's window pass do that.

## What only #358 can prove

- A release archive installed from the signed catalogue or a `.suiteminiapp` file into a real Desk data
  root, with the superapp's trust prompt.
- Each miniapp launched in a real window, not only mounted in jsdom.
- A real phone: 44px targets, TalkBack reading order, and the absence of hover-only controls.
- Canvas's mobile layout: the CSS exists, but there is no automated phone-layout test, so a person
  must do the device pass.
- Help's manual handbook read.
