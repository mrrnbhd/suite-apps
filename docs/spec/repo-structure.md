---
audience: developer
---

# Repository and miniapp structure specification

Status: draft 0.1. Target layout and ownership. The product contract is [superapp.md](superapp.md);
the pipeline is [ci.md](ci.md); the delivery contract is [delivery.md](delivery.md).

## 1. Shape

**R1.1** One pnpm workspace. The root lockfile is the only lockfile. Shared packages are
`workspace:*`; no git-tag pins, no `link:` paths, no second package manager.

**R1.2** One tree with three roots. `superapps/<superapp>` is a superapp and owns its shell, tests and docs.
`miniapps/<app>` is a miniapp workspace package (`@suite/<app>`) whose `miniapp/` holds the source; the
renderer and private code live in the app's `src/`. `services/relay` is the relay. A shared package
lives under root `packages/` only when two or more apps consume it; an app has no nested `packages/`.
Cross-app documentation is `docs/` and the Flatpak manifests are `packaging/`. Every frozen shell has
retired.

**R1.3** The desktop superapp is `superapps/desk` (`@suite/desk`), and it is the way in: it reads a verified
index, installs miniapps and opens them. It is the only desktop install path. The legacy Start hub was
retired in [#314](https://github.com/mrrnbhd/suite-apps/issues/314); its catalogue and Home moved
here, and a frozen Flatpak keeps its documented `flatpak install` line. Go is the mobile superapp. The
relay is `services/relay`, with the server and its relay store together in one package.

**R1.4** Flatpak manifests live in `packaging/flatpak/`. The spec lives in `docs/spec/`. Cross-app
docs live in `docs/` in three sections: the handbook, the developer documentation and the
specification. A retired app keeps its last published artifact and changelog;
its developer docs move into the miniapp or `docs/`.

## 2. Miniapps

**R2.1** One miniapp format for desktop and mobile. `@suite/miniapp` owns the manifest, canonical bytes,
signature, capabilities and superapp fit. `@suite/superapp-runtime` owns the archive reader/writer and scoped
store. Go verifies the same canonical bytes and capability vocabulary; `superapps/go/src/contract/miniapp.ts`
keeps only the Go-specific manifest fields and checks. This closes #202.

**R2.2** A miniapp is a workspace package. `miniapps/<app>` is `@suite/<app>`; its `package.json`
declares `"suite": { "miniapp": true }`, owns the miniapp's build toolchain, and its `miniapp/` directory
holds the source. `miniapp/` MUST contain `miniapp.json` (the source manifest, whose `version` equals
the app version), `src/` with the miniapp entry and its prelude, one `vite.config.ts` build config, at
least one `*.test.*` run by the package's `test` script, and a `README.md` that links
[the miniapp authoring reference](../developer/reference/miniapp-authoring.md). The source-only rules apply to
`miniapp/`: no `node_modules/`, `dist/` or other generated directory may live under it, and the build
writes its artifact to a generated output directory outside it. The package's installed tree is
`miniapps/<app>/node_modules/`, which pnpm creates and git ignores. Extra files are permitted.
`node scripts/miniapp-shape.mjs` enforces this minimum in the gate; the authoring reference explains
each item.

**R2.3** The miniapp version is the app version or an explicit miniapp version in one file; it is not
restated in prose. The manifest's file list and signature are generated from the build output, not
hand-edited.

**R2.4** A miniapp declares its documents, blobs, sync scopes, capabilities, widgets, components,
locales, export entry and add-ons in the manifest. A field a superapp does not implement is a refusal,
not a silent skip. [manifest.schema.json](manifest.schema.json) is the field list and the closed
capability vocabulary; a checker reads it rather than repeating it.

**R2.5** All four apps are miniapp-owned, and their last Flatpak artifacts stay published. Canvas,
Planner, Budget and Help ship as `miniapps/canvas`, `miniapps/planner`, `miniapps/budget` and `miniapps/help` with
their shells and Flatpak lanes retired and their last artifacts still published. The miniapp owns the
renderer, the document layer and the docs generator; there is no remaining shell. A retired app is not
deleted for agreeing with the bar: its last artifact stays installable, and the shell retires only
after the [retirement checklist](../developer/reference/decisions.md#retiring-a-frozen-shell) moves what remains
into the miniapp.

## 3. Ownership

**R3.1** Each app or package has an owner in `.github/CODEOWNERS`. A change that spans apps needs the
owning owners; changing a sibling to make one app pass is not the fix.

**R3.2** Contract boundaries: `@suite/miniapp` (manifest and signature), `@suite/superapp-runtime` (archive and
scoped store), `@suite/miniapp-runtime` (miniapp-side services), `@suite/contracts` (widgets, screens,
sync capability), `@suite/document-runtime` (renderer replica and atomic store). A change to one is a
contract change and lands with its tests.

**R3.3** The superapp never parses an app document payload; the miniapp owns its schema. A shared package
must not import Electron, Node or DOM unless its package name and README say so.

**R3.4** A spec clause is the anchor for a change. A PR that implements a clause cites the ID
(`S4.2`) in its body; a test that covers one carries `// spec: S4.2`.

## 4. Release identity

**R4.1** The superapp is `desk` and `go`. A miniapp is per app. A retired app keeps its last Flatpak
artifact and is not on a channel. A channel
belongs to the superapp; a miniapp carries a version.

**R4.2** The app's `package.json` owns the app version; the Android Gradle file owns the Android
version; the miniapp manifest owns the miniapp version. Cross-references link the file, never restate the
number.

**R4.3** A release tag names the rolling suite (`suite-YYYY.MM.DD`) or a pre-release channel page;
per-app tags are retired, because an app's version lives in its `package.json` and the rolling
release carries it. A channel is a branch/artifact identity, not a tag namespace.

## 5. Concurrent agents

**R5.1** One task per branch/worktree. A branch is short-lived and names the issue or clause it
serves. A PR is small enough to review in one sitting; split a change that touches several apps.

**R5.2** Hotspot files are `package.json`, `pnpm-lock.yaml`, `scripts/gate.mjs`,
`.github/workflows/*`, `docs/spec/README.md` and the shared contracts. A change that touches one is
small and calls it out; a lockfile-only change is a dedicated chore PR where possible.

**R5.3** An agent runs the owning app's `--only` gate before pushing. It does not run the full e2e
unless the task needs it. The merge queue and nightly own the full proof ([ci.md](ci.md) C1.2).

**R5.4** Generated files (`.dev/`, build output, docs index, gate status) are not committed. A
generated page is refreshed by its script, not hand-edited.

**R5.5** A review-only agent comments or requests changes; it never merges. The coordinator runs the
merge queue; it is the last check.

## 6. Migration

**R6.1** The tree move is the one recorded exception to a staged migration. `superapps/`, `miniapps/`,
`legacy/` and `services/` landed in one mechanical pull request
([#429](https://github.com/mrrnbhd/suite-apps/pull/429)) rather than app by app, because two path
conventions alive for weeks cost more than one reviewed diff. It changed paths only — no behaviour,
package name or gate row — and the proof is the gate: it stayed green on the same rows and began
discovering `scripts/*.test.mjs` from the directory in the same change, so a moved test could not
silently stop running.

**R6.2** The rest of the migration stays staged. The order is:

1. **Unify the contract.** `@suite/miniapp` becomes the one parser; Go imports it; both superapps accept the
   same manifest. Add fixtures and superapp-fit tests.
2. **Standardize miniapp source.** Every miniapp gets `miniapps/<app>/miniapp/` with the same shape. Move
   Budget and Planner first; they already have a miniapp directory.
3. **Port one legacy app.** Budget is the first witness: signed miniapp, documents, export/import,
   launch in a window, install/update/remove. Do not port the next app until the first passes.
4. **Retire the old path.** When an app is a miniapp, remove its Flatpak release lane, keep its last
   artifact, and delete the shell once the miniapp is the app.
5. **Retire the hub.** Start's Home and Screens manager moved into the superapp and the rest of the hub
   was removed (#314); there is one install path, the superapp catalogue, not two.

## 7. Non-goals

- No second package manager, build system or lockfile.
- No app-private package under root `packages/` unless a second app consumes it.
- No miniapp source outside `miniapps/<app>/miniapp/` and no hand-edited built manifest.
- No second widget descriptor or a Go-only manifest.
- No long-lived feature or channel branches; channels are artifacts.
- No generated file committed as if it were authored.
