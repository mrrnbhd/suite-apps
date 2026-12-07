---
audience: developer
---

# Decisions

The rules that shape this repository. Each is current; the code follows it. Cross-boundary superapp, miniapp,
relay and catalogue behavior is owned by the [superapp specification](../../spec/superapp.md); this page
states the rationale, and [Status](./status.md) records what exists.

## Workspace

- One pnpm workspace. The root lockfile is the only one installed.
- Shared packages are `workspace:*`. Never reintroduce a git-tag pin or a `link:` path.
- One root toolchain and one written quality bar; the enforced commands and recorded debt live in
  [CONSTRAINTS.md](../../../CONSTRAINTS.md).
- Each app owns its gate. The root gate builds shared packages once, then runs each app's gate in
  dependency order.
- The gate is local and CI runs the same command. `--fresh` proves a commit, not the working tree. A
  pull request runs the rows its diff can break (`scripts/affected.mjs`); the merge queue proves that
  exact SHA and runs a row's e2e suite when one is marked (no row marks one after Start's retirement,
  #314); the nightly keeps the full gate; `main` on push runs the prelude only. The `vm` remote and
  its gate are retired.
- `@suite/desktop` is shared Electron policy. The superapp is the only Electron app left.
- The superapp chrome's styles are one file, `@suite/ui/chrome.css`, exported by the package. Desk, Go
  and the workbench import it; a superapp keeps only its page geometry and its own surface treatment.
  A superapp that redefines a chrome component's rule is the drift this replaced.
- Suite Help is the documentation reader and it ships as a signed miniapp. Its renderer, docs generator
  and version live in `miniapps/help`; the Electron shell is retired and the last `run.suite.help`
  Flatpak stays published. It indexes every file and declaration and renders the handbook and the
  developer reference from `docs/`. It is Vite + React Router + Fumadocs headless, served from
  `suite-pack://<container>.help/index.html` with hash routing; the miniapp catalogue owns updates.
  `docs/` and each app's `docs/` remain the source of truth.
- The docs have three sections: the handbook, the developer documentation and the specification.
  The handbook is for a person using Suite; the developer documentation follows Diátaxis; the
  specification is the normative contract. Help renders the pages and owns no second index over the
  tree. A page declares `audience: user` or `audience: developer` and the reader routes it.
- The [decisions](./decisions.md) page owns the rationale. A new page needs an owner decision.

### The agent skill stack moves to vendor skills (2026-12-04)

The repository is experimenting with a vendor skill stack instead of the retired Suite-authored
procedures. `impeccable` stays the UI authority; Orca keeps the worktree and orchestration skills;
the rest are installed from upstream and tracked in `skills-lock.json`. The six `suite-*` skills and
`storybook-workbench` are removed. The Storybook procedure moved to
[Storybook workbench](../how-to/storybook-workbench.md), and the OCR wrapper moved to
`scripts/review.mjs` so the `review` job in `.github/workflows/release.yml` still runs.

This is a deliberate temporary exception to the “roughly fifteen active skills” target: 21 repository
skills plus the five global Orca skills. The architecture review after the refactor is the prune
checkpoint. OpenCode V2 is the only agent surface; Claude Code, Codex and Command Code hooks are not
wired. `insecure-defaults` is omitted because Trail of Bits ships it only as a Claude Code plugin
command, not an Agent Skill.

`constraint-driven-development` owns the replacement quality bar in `CONSTRAINTS.md`. The refactor
reconciles it with `docs/spec/standards.md` rather than keeping two contracts.

### The trunk stops re-running the full tree (#407, #422)

Recorded 2026-11-25.

- **`main` on push runs the prelude only** — the `libraries` build, every shared package suite two at
  a time, the `scripts` checks and the Budget miniapp round-trip — to confirm the merged SHA resolves
  and the declared project set is intact. The merge queue's whole-row run is the proof for the exact SHA, the 02:00
  nightly is the scheduled full-tree proof, and `workflow_dispatch` keeps the full `--fresh` tree as
  a manual proof.
- **The basis is measured.** In a fixed 24-hour window of about 2,100 job records (#422), 88 of 94
  trunk pushes were already queue-proven SHAs, the trunk's full-tree export had 0 true catches in 56
  hours, and 15 of its reds were false — a `biome check .` that saw zero files. About 1,540
  job-minutes a week went to re-proving what the queue had proved.
- **Expected and re-measured.** Trunk job-minutes should fall from about 220 to about 15 a day, and
  after a week the same window should show no trunk red that the queue did not also catch.
- **The docs moved with the decision.** This rewrites "`main` runs the full fresh gate" in
  [ci.md](../../spec/ci.md) (C1.2, C4.4) and the root `AGENTS.md`; the workflow edit lands separately.

### Slop builds only the superapps the push changed (#407, #422)

Recorded 2026-11-25.

- **The push diff decides.** `slop.yml` gains a `slop-targets` job that reads the push diff and the
  workspace graph: a Desk source change builds only the Desk Flatpak, a Go change only the slop APK,
  and a shared package reaches a superapp only through its declared dependencies. A scripts, packaging,
  lockfile or unrecognised path rebuilds both. The fallback is deliberate: a stale slop artifact is
  worse than a saved minute.
- **A docs or workflow-only push publishes nothing.** Its run is the `slop-targets` job alone, green,
  with one sentence in the step summary.
- **Measured before, expected after.** Scoping the 8 slop pushes in the #422 window
  (2026-11-24T17:39Z → 2026-11-25T14:26Z) skips 2 of 8 (`f9bd6244`, `9b04236d`) at about 4.3 minutes
  each: about 1.1 of 4.9 minutes per push. A push that touches one superapp saves its ~1.9-minute APK or
  ~2.5-minute Flatpak path instead.
- **actionlint moves into `fast`.** The separate always-on `workflows` job is gone. `fast` runs Go
  setup and actionlint only when the diff touches `.github/workflows/`, from the `workflows` output
  `scripts/affected.mjs` already computes. In the window's 33 merge-queue runs, 19 (58%) touched no
  workflow file, so they no longer pay its ~0.35 minutes.
- **The proof is untouched.** Neither cut changes the merge-queue row set, the nightly full gate, or
  the `ci` aggregator's assertions.
- **A scoped superapp build still builds its dependencies.** The first Go-only push after #448 failed
  with `Rolldown failed to resolve import "@suite/miniapp"`: the Go APK step had been leaning on the
  Desk Flatpak step to produce the workspace packages' `dist/`. `android-release.mjs` now builds
  `@suite/go^...` before the app, the same way `flatpak.mjs` already built the libraries for the
  Desk path. Fixed forward under #422; #448 was not reverted.

### One prelude per pull request, and the two long rows shard (#693)

Recorded 2026-12-07.

- **The prelude is one job, not a copy per row.** The tracked-`dist` check, the shared libraries
  build, the shared suites and the scripts row are identical for every affected row. They run once in
  a `prelude` job that uploads the built package `dist`; each row runs
  `--only <row> --prelude-dir .prelude` and copies it instead of rebuilding. The manifest names the
  commit, and a missing artifact, another commit or a missing `dist` fails the row: a silent rebuild
  is the duplicate being removed, and a mismatched artifact would prove the wrong tree.
- **Two rows shard by the runner's own rule.** `canvas` and `ui` declare two shards in
  `scripts/lib/pipeline.mjs`; each shard job sets `SUITE_GATE_SHARD`, and `scripts/test-shard.mjs`
  forwards it to Vitest's `--shard`, which hashes each test file's path and slices the range. The
  split is stable across machines, and the two shards together are the row. A row that declares no
  shards refuses `--shard`.
- **The basis is measured.** In run 47823666363 (2026-12-07), ten row jobs each re-ran the prelude;
  `apps (canvas)` took 6m01s and `apps (ui)` 3m31s, of which the gate step was 5m39s and 2m43s. The
  shared prelude is inside each of those job times.
- **Expected, then measured again.** One prelude per pull request instead of one per row removes that
  shared work from the row jobs, and two shards put the tests of the two longest rows at about half
  their gate step. The run summary carries repo, shard, seconds and result so the next cut is
  measured rather than guessed.
- **The proof is untouched.** The row set, the merge-queue proof, the nightly full gate and the `ci`
  aggregator are unchanged; `--fresh` still owns the commit proof and does not accept a prelude
  artifact.

## Layout

- The repository has four roots. `superapps/<superapp>` is a superapp (`desk`, `go`), `miniapps/<app>` is a miniapp
  workspace package (`@suite/<app>`) whose `pack/` holds the source and whose renderer and
  private packages live beside it, `services/relay` is the relay, and `studio` is the dev-only
  design surface. Shared packages live at the
  root `packages/`, cross-app pages in `docs/`, and the Flatpak manifests in `packaging/`. Every
  frozen shell has retired.
- Packages used by two or more apps live at the root `packages/`.
- Planner and Budget share `@suite/document-runtime`: one renderer replica owns the `observe` call
  site, and one main-process store owns the debounced temp-file rename. Each app keeps its document
  factory, schema, file format, directory and backup policy.
- Suite Desk and Suite Go share `@suite/superapp-policy`: the consent tiers, record, install-time
  recording, re-ask and legacy migration run once behind injected storage, clock, log and copy
  ports. Each superapp keeps its file or key, its warning prefix and the sentences a person reads.
- The top bar is a superapp–app contract: the superapp keeps `mark` and `controls`, and the active app takes
  over the middle. [Menu bar](../explanation/menu-bar.md) names the seven zones.

### The repository moved to superapps/, miniapps/, legacy/ and services/ (#408, #429)

Recorded 2026-11-25.

- **The move is one mechanical pull request, not a rename with rewrites.** It landed as #429:
  `apps/desk` → `superapps/desk`, `apps/go` → `superapps/go`, `apps/<app>/miniapp` → `miniapps/<app>/miniapp`, the
  rest of Canvas, Planner, Budget and Help → `legacy/<app>`, and `apps/sync` → `services/relay`.
  Package names, gate rows and commands did not change.
- **Why one PR.** A staged move keeps two path conventions alive for weeks, and every page, script
  and test that names a path is then edited twice. One reviewed diff with a green gate is cheaper
  than weeks of parallel truth. This is the recorded exception to spec R6; the rest of the migration
  stays staged.
- **What proved it.** The gate ran the same rows and stayed green, and the same change made the gate
  discover `scripts/*.test.mjs` from the directory instead of a hand-maintained list, so a moved
  script test could not silently stop running.
- **No migration.** Paths are build and working-copy facts; no user data directory names one.

### The design studio is a dev-only root (`studio/`, #681)

Recorded 2026-12-06.

- **A fourth app root, never shipped.** `studio/` is `@suite/studio`, a private Vite app. It is not
  a miniapp and not a superapp: no packaging script reads it, no release carries it, and it has no
  CSP on purpose. Live mode injects a picker from `http://localhost:8400`, and a production policy
  would refuse it. The shipped renderers keep their policies; Canvas's pack CSP is untouched.
- **It reads the design system from source.** `vite.config.ts` aliases `@suite/ui` and
  `@suite/theme` to their `src` entries, the files Storybook already scans. Consuming the built
  package would put every picked node under `node_modules/@suite/ui/dist`, which Live hard-excludes,
  so an accept could never reach the source it is meant to change. The alias is not a second
  component base.
- **Storybook stays the catalog.** The workbench owns the props, the axe stories and the theme
  matrix. Studio is the free-form surface and links to the workbench instead of duplicating it.
- **Live's source mapping stops at the app root.** A canvas element resolves to `studio/src` and
  accept is mechanical. A shelf primitive resolves to `packages/ui/src`, so it is wrapped with
  `live-wrap --file ../packages/ui/src/<Component>.tsx` and finished through the agent-driven
  fallback. Copying the primitive into Studio would be a fork and is refused; the extra `--file`
  step is the accepted cost until Live can follow a workspace alias.

### Help's renderer and docs generator live in its miniapp (#432)

Recorded 2026-11-25.

- **The miniapp owns the source.** The handbook reader, theme and renderer entry moved from
  `legacy/help/src/renderer` to `miniapps/help/pack/src/renderer`. The miniapp entry and the desktop shell
  both compile that one copy; only the router differs.
- **The generator moved with it.** `index-code.mjs`, `sync-docs.mjs` and their link helper now live
  in `miniapps/help/scripts`. The miniapp runs them directly, and the shell's `index` and `sync` commands
  call the same scripts.
- **Generated output belongs to the miniapp.** The code index writes `miniapps/help/public/data`, and the
  handbook mirror writes `miniapps/help/.generated/docs`; both are ignored and outside `pack/`, so the
  miniapp-shape rule still holds.
- **Why.** A miniapp that reads its source, scripts and generated files from the frozen shell keeps the
  old inversion one layer above `node_modules`. Moving the files makes the miniapp's build honest
  without changing what a reader sees.

## Desktop superapp

- **One desktop superapp.** `superapps/desk` (`@suite/desk`) is the desktop superapp. It is one Electron app
  that opens signed, sandboxed miniapps as tabs, and it owns the catalogue, Home, the Screens manager,
  routing and miniapp updates. Start is gone (#314); the frozen Flatpaks remain installable with their
  documented `flatpak install` lines. The superapp is alpha, and the miniapp bar below is still how a miniapp
  earns a place.
- **The shipping bar is proven by an app, not by a window.** [Shipping miniapps](#shipping-miniapps) is the
  bar, and Budget is the first witness.
- The superapp is not the same-process container that [Architecture](../explanation/architecture.md)
  rejects: each miniapp gets its own `WebContentsView`, custom-protocol origin and session partition.
  One renderer that mounts every domain is still rejected, because it loses per-app isolation,
  crash boundaries and accessibility boundaries.
- Miniapps are renderer-only: no Node, no raw filesystem, no network unless the manifest declares it.
  The superapp brokers files and documents as opaque bytes scoped by the sender's miniapp id, and never
  parses an app document.
- The superapp owns its space document. A **Space** is the user-facing grouping — not necessarily work;
  a **Container** is the local data identity; a **Session** is the local set of open windows and tabs.
  The space document is a Loro document with the superapp's own schema; it is container-ready, but v1
  exposes one default container and flat tabs. App documents and sync keys stay with their miniapps.
  A domain app may still call its own document a “workspace” in its own docs; the superapp does not use
  that word for superapp state.
- The superapp owns the chrome and renders miniapp-declared contributions (commands, menus, toolbar,
  status, widgets). A miniapp draws only its content; it never renders into superapp DOM.
- Superapp-only chrome is the `@suite/ui/chrome` subpath. `HostTabBar`, `NewTabPicker`, `FirstRun`,
  `PackCard`, `PackRail` and `MenuBar` are the window's own parts; `PackLibrary`, `PackSettings`,
  `ScreensSurface`, `CommandSurface`, `NoticeBar` and `HostMenuBar` are the superapp surfaces. Each
  surface is presentational — props in, callbacks out, no store, route, document or superapp service —
  so Desk and Go mount the same component over their own model and the workbench draws it once. A
  miniapp imports the miniapp-safe `@suite/ui` entry; Desk and Go import the subpath. The package exports
  make the boundary visible in review, and `src/chrome/boundary.test.ts` fails if a miniapp crosses it.
- **A superapp that skips preflight owes the controls its own reset.** The shared components are Tailwind
  class names, so a superapp must give Tailwind their source, and Desk's legacy page cannot take the
  unlayered preflight that Go and the miniapps import. The first version skipped preflight and replaced
  nothing, so the island kept the browser's control defaults — an outset tab button, a grey Sync pill,
  an underlined brand link — and only Storybook, which has preflight, looked right. The superapp declares
  the small reset it needs (`button`/`input`/`select`/`textarea` unstyled, no anchor underline) in the
  `base` layer, below `utilities` and below the unlayered legacy rules, so a control that styles
  itself still wins. A workbench story is not proof a superapp renders correctly; the proof run is.
- **The superapp's theme sheet is `!important`, and that is the contract.** A miniapp ships its own `:root`
  fallbacks so it is legible before the superapp paints it. Electron's `insertCSS` is ordinary author CSS,
  so it loses to the miniapp's own `:root` on source order and the shipped palette won for every installed
  miniapp. The resolved sheet therefore declares every role and scale value `!important`; anything less
  is a miniapp that silently ignores the superapp's theme. Go does not share the bug because it paints inline
  style properties on the frame's root, which already outrank the document.
- A new tab asks two questions: which surface, then which document. The picker lists the five most
  recent documents first and opens a miniapp's second level when it declares documents; a miniapp that
  declares none opens directly. The word for a document is the miniapp's (`name.singular` /
  `name.plural` in its manifest), not the superapp's.
- Signed miniapps are the release rule. The spike loads directory miniapps for development and must not
  ship as a release path.
- A superapp agent is not built now. The superapp installs miniapps into its own data directory and leaves
  Flatpak deployments to Flatpak; it holds no superapp command execution grant. A D-Bus agent remains
  the alternative if a future surface needs to manage deployments, and it would be a second package
  manager until it earns its keep.
- No service owns sync membership or keys. One service owning them would collapse the sandbox
  isolation; [sync is a capability](./sync/capability.md) that moves
  sealed frames and readable membership.
- `@suite/sync-desktop` is shared mechanics, not shared trust. The group, relay pin, cursor, pending
  join, frame queue and reconnect live once for Canvas and Planner; each app injects its own data
  directory and identity, keeps its own `sync/contacts.json` decision, and keeps its capability and
  IPC surface. A shared contacts file would move a per-app trust decision across the boundary and is
  rejected here.
- The W3C MiniApp model contributed the superapp, the manifest, declared capabilities and the lifecycle.
  Its packaging specification is retired, so there is no compliance target.

### The desktop superapp is Suite Desk (#335, #392)

- The desktop superapp's product name is **Suite Desk**, replacing Suite Shell; Suite Go keeps its name.
  The pair reads as two places — the desk and the go — rather than two technologies.
- **Tier 1 (#335) changed the words, labels and mark.** The identity stayed `@suite/shell`,
  `apps/shell` and `run.suite.shell`, so an existing install updated in place.
- **Tier 2 retires the shell identity.** The package is `@suite/desk`, the directory is `superapps/desk`,
  and the Flatpak ids are `run.suite.desk`, `run.suite.slop.desk`, `run.suite.nightly.desk` and
  `run.suite.preview.desk`. The environment is `SUITE_DESK_*`, the superapp declaration is `DESK_HOST`,
  the gate row is `desk`, and release artifacts are `suite-desk-*`.
- **The new id is a fresh start.** A Flatpak id is the application identity, so an existing
  `run.suite.shell` install does not update into `run.suite.desk`; it is a second app until the old
  card is removed. The owner chose no data migration: the new id opens an empty data root, the old
  `~/.var/app/run.suite.shell` install and data are ignored, and the owner may remove them. The old
  refs are retired by a one-time fresh-start wipe of the signed remote and are not rebuilt or
  republished.
- The platform kind stays `desktop`. "Shell" remains an implementation word for the Electron chrome
  (`ShellWindow`, `ShellTab`), a POSIX shell or a shell command, never a product or install identity.
- Both superapps carry the mark Start used: `superapps/desk/build/icon.png` and its sized set under
  `superapps/desk/build/icons/` are Start's own artwork, recovered from the commit before Start's
  retirement (#314), and Go's launcher icons are generated from the same bytes. The name differs
  between the superapps; the logo does not.
- **The in-app brand wears that same mark.** `SuiteMark` draws Start's own monogram on the icon's
  `#16161a` tile with its white ink, and the shared `HostMenuBar` uses it as its default `mark` in
  both superapps. The pair is published as `--suite-mark-tile` and `--suite-mark-ink` in every preset,
  not read from `--accent`: the icon in the dock cannot follow a theme, so the mark inside the
  window may not either. A preset that recoloured it would give the app a second identity.

## Blobs and export

- A miniapp's blobs belong to one of three content-addressed stores: `asset` (the person's originals,
  exported), `derived` (not exported by default) and `cache` (disposable). A manifest names a store
  and declares its class; the class is the physical store, scoped to the miniapp and named by the
  SHA-256 of the bytes. A read re-hashes the bytes and refuses a mismatch, and clearing `cache`
  removes only cache. The superapp cannot prove a cache blob is regenerable, so "never the only copy" is
  the miniapp's promise; backing up `asset` and `derived` is still open.
- Export is a superapp-owned bundle. The superapp picks the destination and gives the miniapp's declared
  `export` entry a save handle scoped to relative paths inside it; `miniapp.json` and `assets/` are
  reserved for the superapp. The superapp writes every `asset` as its original bytes at `assets/<sha256>`,
  records each with its hash and length, verifies every hash, and writes the manifest last.
  `derived` and `cache` are not exported.
- A miniapp that declares no `export` entry is exported for its assets anyway, with `packExport: null`
  and no document entries. S6.8 says a miniapp declares one; refusing the whole export over a manifest
  omission would strand a person's assets, so the bundle records the omission instead. The choice is
  tested in `superapps/desk/src/exportBundle.test.ts`.

## Backup

### One encrypted bundle for the installation

Recorded 2026-12-03. Owner-approved.

A person moves a Suite installation with one `.suitebackup` file. This slice is the file and the
conservative restore; sync transport, a cloud service, merge restore and miniapp archives are not in it.

- **The container carries its parameters.** A readable header records the format version, cipher
  (`AES-256-GCM`), scrypt `N`, `r`, `p` and `dkLen`, a salt, an IV and the ciphertext length. The whole
  header is the GCM additional authenticated data, so a changed parameter fails instead of deriving a
  different key. The defaults are scrypt `N = 2^15`, `r = 8`, `p = 1`, `dkLen = 32`; a later change
  raises them and still opens an older file with the parameters that file wrote. The accepted read
  bound is `N <= 2^16`, `r <= 8`, `p <= 2` (about 64 MiB) with a 128 MiB scrypt `maxmem`, so a
  hostile header cannot force an unbounded allocation on a phone.
- **The manifest names its superapp.** The encrypted table records `superapp: "desk" | "go"`. The two superapps
  store the same kinds under different paths (Desk `files/**`, Go `miniapp-files/**`; Go documents need
  `state/documents.json`; Go keeps shell state in one `localStorage` map), so a bundle is not
  interchangeable. A restore passes its own superapp to `openBackup` and refuses the other superapp's bundle
  before any write. Cross-superapp portability is #575, built on the portable identity in S2.8; it is not
  claimed here.
- **Names stay inside the ciphertext.** The entry table `{kind, path, size, sha256}` is encrypted with
  the bytes, ordered by path then kind. Four kinds are `document`, `miniapp-file`, `state` and `identity`.
  Every hash is verified after decryption; one mismatch refuses the whole bundle. The read path
  re-applies the inclusion rule, so a bundle cannot name an escaped path or a kind that does not match
  it.
- **The read has a budget.** Before decrypt, the container is capped (default 512 MiB, Go 256 MiB).
  After decrypt, the manifest length, entry count, per-entry size and total entry bytes are capped
  again. A bundle over any cap is refused with its own sentence before the caller sees a byte.
- **The set is the installation, not the caches.** Documents, miniapp files, the publisher trust store,
  consent, revocations, Screens and the Screen index, the device key, the theme choice, recents,
  reminders, the space document and the installed-app metadata are included. Caches, downloaded miniapp
  archives, the installed miniapp code, relay state, logs, development miniapps, locks, temporary files and
  `*.corrupt-*` or quarantine copies are excluded. The installed-app list is a record for the person;
  the catalogue does not reinstall automatically, and a Desk restore removes the installed miniapp code
  because it replaces the whole root.
- **Restore is conservative.** The bundle is decrypted and verified in memory. The entries go to an
  owner-only staging directory beside the data root, on the same filesystem, and the staged files are
  fsynced before the swap. A pre-restore backup of the existing root is written with its own random
  key; that key is saved beside it as a 0600 `.key` file, so the incoming bundle's passphrase never
  opens this device's previous data. Only then is the old root moved aside and the staged tree renamed
  into place. A recovery marker is written with the exact phase before each rename; on the next start, a
  missing root with a replaced tree is put back, and a recreated root beside an `old-moved` marker is
  not trusted. A failure before the rename leaves the old data untouched; a failure during it puts the
  old root back; if that rollback also fails, the superapp stops so the next start can restore the replaced
  tree instead of continuing with a missing root. If both roots are missing, the next start restores
  the pre-restore bundle automatically; if that fails, the native start error names the bundle and its
  key and the superapp stops rather than opening an empty installation. The superapp restarts after a success.
- **Go rolls back.** The phone has no atomic rename across `localStorage`, IndexedDB and Capacitor's
  filesystem. It keeps the previous stores in memory and puts them back if a later write fails; if even
  that fails, the pre-restore bundle and its key in Documents are the recovery path, and the refusal
  names both. An absent `state/local-storage.json` clears the shell state rather than merging it.
- **The identity choice is real.** A bundle that carries the device key may replace this device's key,
  but declining is allowed and keeps the current key. A bundle with no identity also leaves the current
  key alone; a device that has none creates a new one on next start. Two live devices with one identity
  can conflict in sync, so the choice is explained in the surface. A restored identity derives the same
  miniapp keys; the derivation test proves the same public key.
- **One format, two adapters.** `@suite/superapp-policy/backup` owns the container, the KDF, the entry
  table, the inclusion rule and the superapp marker. Suite Desk and Suite Go adapters only enumerate their
  own stores, so a format change happens once and a restore cannot read the other superapp's data.

The absent portable identity (S2.8) is unchanged: this backs up the superapp's existing device key, not a
new user-held root. It moves the installation; it does not make the key portable across independent
roots or across superapps.

## Encryption at rest

### An opt-in encrypted workspace (#593)

Recorded 2026-12-03. Owner-approved.

Document files and records are readable by anyone who has the device or a copy today. Delegating
at-rest protection to the operating system is honest, but it is a caveat rather than a product
promise. This decision makes documents at
rest a feature with a key and a recovery path. It is a target: the ledger stays `Absent` until the
codec, the superapps and the device pass exist.

- **The threat model is small and stated.** A lost or stolen device, a copied document and a cloud
  folder without the key are covered. An unlocked session, malware, a keylogger and a compromised
  operating system are not. Swap, hibernation, crash dumps and filesystem snapshots are not covered;
  OS full-disk encryption stays recommended. The copy says this on the enabling surface, not only in
  the spec.
- **Opt-in, documents first.** A person enables it per installation. Default-on for new installs is a
  later decision after migration and recovery are proven. The first slice covers superapp document
  envelopes — today Canvas, Planner and Budget; Help declares no document — and every superapp-written
  copy of one. Miniapp files, caches, logs, recents, reminders, consent, publisher trust, Screens, the
  Space document, installed code and sync state stay outside the promise and are named in the UI.
- **Envelope v2 is self-contained.** The payload is AES-256-GCM under a random workspace key; the
  header carries the cipher, KDF parameters, salt, IVs, workspace and key ids and two wrapped copies
  of the workspace key. The header's immutable core is the payload's additional authenticated data;
  the KDF and salt sit in the passphrase wrap's own context, the recovery wrap has its own, and
  changing a passphrase never re-encrypts a payload. A single document plus the passphrase or the
  kit opens on a new installation that does not hold another workspace, which is what makes a copied
  file and a restored installation work. Miniapps do not change: the superapp hands plaintext through the
  existing document handle.
- **Two ways to unwrap one key.** A random 32-byte workspace key is wrapped by a scrypt-derived
  passphrase key and, separately, by a random recovery key in a one-time kit. The passphrase is never
  stored; the unwrapped key lives in superapp-process memory (the Electron main process on Desk, the shell
  on Go) while the workspace is unlocked. The kit, then the migration marker, is written before the
  first document converts, because converting first would leave the only key in a process that can
  crash. Losing both the passphrase and the kit loses the documents, and the UI says
  so before enabling. There is no account, escrow or server copy.
- **Rewrap is not rekey.** Changing the passphrase or replacing a lost kit rewrites header wraps and
  leaves payloads alone. It also rewrites every superapp-owned copy with a readable v2 header — the
  `.bak`, the pre-migration copy and a readable quarantine copy; a quarantine copy it cannot rewrap
  is outside the guarantee and must be deleted before the change is called complete, and the person
  may keep it only with the warning that the old secret still opens it. Replacing the workspace key
  itself re-encrypts every payload and is a later clause, together with per-document keys, key
  rotation on member removal and an OS keychain unlock.
  One workspace key means one leaked document plus the secret exposes the workspace; the spec says
  that plainly instead of implying per-file isolation.
- **Unlock once, lock deliberately.** Unlock is once per session per workspace. Lock clears the key on
  an explicit action, on quit or the last window, after a recorded idle interval (default fifteen
  minutes) and on process death. Go keeps the key across a quick background and resume while the
  process lives, measures idle across background time, and shows the lock screen before the first miniapp
  frame when the interval elapsed; process death always locks. The threat model does not promise
  anything about an unlocked session, so the rule is stated rather than left to Android's scheduler.
- **The recovery experience is part of the design.**
  [The recovery UX brief](../explanation/encryption-recovery.md) owns the screens and copy for enabling,
  the kit, unlock, migration and errors, in the person's words: protect, lock, unlock, passphrase,
  recovery kit. The technical terms stay in the spec. The implementation and review slices load
  `impeccable` before UI work, and a change to what is protected or lost goes back to S13.5/S13.9
  first.
- **Migration leaves no plaintext document behind.** Enabling writes the kit, records the migration
  marker, then converts each document to an encrypted temporary file, verifies it, writes an
  encrypted pre-migration copy, converts the `.bak`, renames over the plaintext and resumes from the
  marker after a crash. The marker is written before the first document is touched. A corrupt
  document stops the flow by name; nothing is replaced by a fresh document.
  Renaming is not erasure, so the copy does not claim secure erasure and recommends full-disk
  encryption for the transition. A plaintext copy the person made earlier cannot be recalled.
- **Two passphrases, one plaintext export.** The `.suitebackup` bundle stays encrypted under its own
  passphrase and carries the v2 bytes unchanged; restoring needs the bundle passphrase and then the
  workspace passphrase or kit, and neither substitutes for the other. A miniapp export, a save-as and
  Canvas's exact backup are plaintext and the export surface says so. The encrypted backup is the only
  encrypted copy of a document Suite writes.
- **Sync is untouched.** Frames are already end-to-end encrypted; the relay, frame format and keys do
  not change. The at-rest key is local, so two devices may hold different keys for one logical
  document. While locked, a miniapp is not running and background refresh may store sealed frames but
  must not apply them. External transports — a Syncthing/Nextcloud folder, an S3-compatible store —
  are [#594](https://github.com/mrrnbhd/suite-apps/issues/594) and out of scope; a transport sees
  sealed frames and metadata only.
- **The spec and the ledger move together.** S6.1 gains envelope v2 and S6.10 owns it; S13.5 becomes
  the promise and its limits; S13.8–S13.11 own the boundary, keys, unlock and migration; S14.5 gains
  the real kit and S14.7 owns the backup, export and sync interactions.
  [encryption.md](../../spec/encryption.md) owns the bytes, error classes and vectors. The ledger marks
  every one `Absent` until a superapp passes the device proof, and the start pages say that only
  `.suitebackup` is encrypted today.

## Miniapps

- `identity.miniapp` is a per-miniapp key derived from the superapp's device key, never the device key itself
  (S2.6, S4.7). The input is the tuple `(publisher id, miniapp id)` under the versioned label
  `suite/miniapp-identity/v1`: the miniapp id alone would collide when two publishers hold one id, and
  the publisher id keeps the key stable across a publisher key rotation while a migration to
  another publisher starts a new identity. A superapp gives a miniapp the public half and signs only the
  miniapp's own data; a miniapp key must not sign relay frames, relay role records or membership
  changes. The superapp's derivation and signing guard are in
  [superapps/desk/src/miniappIdentityKey.ts](../../../superapps/desk/src/miniappIdentityKey.ts) and
  [its decisions](../explanation/superapp-decisions.md#miniapp-identity-and-keys). Both superapps
  derive the key over the same tuple and label, but each keeps its own device key and there is no
  portable or recoverable identity yet (S2.8), so a miniapp sees a different public key per device;
  that portability is the remaining gap.
- **One signed artifact, two transports (recorded 2026-12-01).** `@suite/miniapp` is the miniapp contract
  for both superapps: manifest, capabilities, contributions, file hashes, canonical bytes and Ed25519
  verification. `scripts/miniapp.mjs` signs one `.suiteminiapp`, and Suite Desk and Suite Go verify the
  same canonical bytes, so either superapp installs it. Go defaults `independent` when the shared
  manifest omits it, as it already defaults `isolation` (`isolated`). The superapps differ by transport
  (Desk's contextBridge preload; Go's `suite.frame.v1` iframe bootstrap) and by the capabilities they
  serve, not by the format.
- `@suite/miniapp-runtime` is the miniapp-facing `window.suite` contract and the superapp-agnostic
  `createPackHost`; `@suite/superapp-runtime` is the superapp-side scoped file store, locks and backups.
  Neither imports Electron.
- **The miniapp runtime's inner layers are Effect and `Schema` (recorded 2026-12-06).** The sync
  lifecycle (`core.ts`), the stores under `stores/`, the Node store port and document store, the
  capability-gated superapp builder (`superapp.ts`) and the shared bridge internals decode once through
  a `Schema` codec and carry every failure as a `Schema.TaggedError`: `SyncStoreError`, `SyncGroupError`,
  `RelayPinError`, `EchoRefused`/`EchoTimeout`/`DeviceRemoved`/`RelayClosed`, `CapabilityRefused`,
  `FeatureUnavailable`, `TransportMisconfigured`, `DocumentStoreError`, `NodeStoreError`, and the bridge's
  `WriteFailed`, `NoDocumentOpen`, `PickerUnavailable` and `FeatureRefusal`. A store record is one
  `jsonRecord` (or the group's own `@suite/sync` codec) over bytes, so a reader and a writer cannot drift.
- **A store record that exists but does not decode is a failure, not "nothing saved" (recorded
  2026-12-06).** `null` from a store means the file is absent, which every caller treats as a first run.
  Reading damage as `null` would silently drop a group, a cursor, a relay pin or the contact list and
  start the workspace over, so `loadRecord` answers a corrupt file with `SyncStoreError` and
  `corrupt: true`, and only an absent file with `null`. The two differ on purpose: absent is a first
  run, damage is a decision the caller makes knowingly. A rejected read is the same failure for the
  same reason. **The pending join is the one deliberate exception.** It is the most disposable record
  in the set: losing it means asking for a new invitation, while refusing to build the lifecycle over
  it stops sync for every device that has one in flight — a key-package encoding change would take
  sync down for everybody. So a corrupt pending join is cleared and reads as `null`, and that tolerance
  is a choice rather than an oversight. It is the one record whose damage is neither quarantined nor
  reported: an unfinished invitation holds nothing the person can lose, and announcing a fresh start
  for it would be noise, because the next invitation is the same action either way. The other four stay strict because damage there loses
  membership, position, identity or the contact list, which is exactly the silent drop the rule exists
  to prevent.
- **The miniapp-facing edge keeps its shape.** `bridge.ts` and `superapp.ts` are the interop boundary:
  every miniapp calls them through `window.suite` and already `await`s, so each exported method keeps
  its `Promise` signature and is a `runPromise` edge over an `…Effect` core exported beside it. A
  `MiniappFilePickerError` a miniapp catches is still thrown, rebuilt at the edge from a
  `PickerUnavailable`, so `instanceof` and the sentence hold. `CapabilityRefused` carries the sentence
  a person reads as both `reason` and `message`: a miniapp shows it unchanged rather than translating a
  tag. `stores/*` and `node/store.ts` keep their `Promise` methods for the same reason, with the
  `…Effect` form beside each. Every write defers its work with `Effect.suspend`, so an input the codec or
  the library refuses rejects the caller's promise rather than throwing before one exists. Migrating the
  miniapp call sites is their own slice.
- **A damaged sync record stays a failure all the way to the person, and the refusal has a door.**
  The strict store behaviour reaches the miniapps through the unchanged `Promise` edge, and that is
  intended: a damaged contacts file must not start the pack with an empty contact list and a forgotten
  relay pin. Softening it — a warned empty list, a logged fallback — would be the silent drop
  `stores/record.ts` exists to prevent, with a log line attached. But a permanent refusal with no way
  out is not the strict rule, it is a brick, so three things make it survivable. Canvas's `ensure()`
  (`miniapps/canvas/pack/src/sync/adapter.ts`) catches the `SyncStoreError` and puts its sentence on
  `problem`, so the failure is a sentence in the UI rather than one unhandled rejection per boot and
  one per publish. The adapter reports the record that failed as `unreadable`, and the dialog offers
  one action that moves that record and only that record aside under a `.corrupt-<timestamp>` name,
  so the bytes survive for a report and the person is not asked to hand-delete a file in a directory
  they never see. And because a workspace whose group could not be read may well be
  shared, the title pill says "Sync unavailable" rather than "Nobody else has a copy": `local` is a
  claim about the workspace, and it may only be made by a read that succeeded.
- **A mistyped friend code is its own sentence.** `asWriteFailure` wraps a write, and the contact
  book's validation is not a write: nothing was written, and "The contacts file could not be written."
  sends somebody to inspect a file instead of the code they just typed. The book's refusal keeps its
  voice through the tagged `SyncStoreError`, so a typo reads as a typo.
- **A mis-wired transport fails at construction.** `createSuperappServices` refuses a transport that
  claims a capability and supplies no service, before it returns, with `TransportMisconfigured`. A miniapp
  that booted "healthy" and only refused on its first relay call would look fine until a person tried to
  share a workspace. The refusal is a `runSync` over a tagged failure, the same guard shape #666 kept for
  `assertRelativePath`: a bootstrap has no promise to reject to, so returning a value would be ignored.
- **`MainDocumentStore.flush` resolves after the attempt; `settled` refuses after a failure.** Both apps
  depend on a transient write failure not stopping later saves and neither wraps `flush` in `catch`, so
  `flush` records the failure and resolves. A caller asking "did it reach disk?" awaits `settled`, which
  rejects with the `DocumentStoreError` the write recorded — the same value, with its operation and its
  original cause, not one rebuilt from the message. `writeEffect` puts that failure on an Effect's error
  track: it is `tryPromise`, not `promise`, because `Effect.promise` turns a rejecting promise into a
  defect, which left the declared error channel empty and made the two paths disagree. Both writers
  append to one promise chain, so a promise caller and an Effect caller cannot interleave.
- **Two pin sentences stay duplicated on purpose.** `core.ts` repeats `PIN_REQUIRED_MESSAGE` and
  `PIN_MALFORMED_MESSAGE` because a miniapp cannot import `@suite/sync/node`, and the sync-desktop tests
  assert both copies equal; a change to either must change both.
- **The superapp runtime's data layer is Effect and `Schema` (recorded 2026-12-06).** Every boundary
  that reads untrusted *structured bytes* decodes with `Schema` exactly once: the app envelope in
  `readEnvelopeJson`, a stored consent record, and a backup's header and manifest. The two boundaries
  that are not structured — an archive's entry names and a raw file read — are a predicate and bytes
  respectively, and stay that way. Plain `JSON.parse` and the base64 and percent-escape decoders sit
  behind one `Effect.try` each, so a malformed file is a refusal rather than an exception. Zod is gone
  from the package. Every error is a `Schema.TaggedError`; the old string `code` unions
  (`FileMechanicsError`, `FileStoreError`, `MiniappArchiveError`, `BackupError`) survive as a literal
  field on one tagged class, so `catchTag` and a host's `instanceof` name the same value. Where a superapp
  awaits or catches a method, its signature is unchanged: the public function is a `runPromise`/`runSync`
  edge over an Effect core, and the Effect form is exported beside it as `…Effect`. Converting the host
  call sites to the Effect forms is a later slice.
- **Both document boundaries refuse an excess property (#665).** The miniapp manifest is refused when it
  carries a key its schema does not declare, because a field a superapp does not know is a reason to
  refuse the miniapp. An app's own envelope is refused on read for the same reason: `readEnvelopeJson`
  decodes with `onExcessProperty: "error"`, so a key the app's schema does not name is reported at its
  path rather than carried past the app that owns the shape. A reader that wants to preserve a key adds
  it to its schema, which is where the decision about that field then lives.
- A miniapp's `files` capability is a **scoped filesystem**, not an arbitrary path API: relative paths
  inside the miniapp's root, superapp-owned atomic writes, backups and locks; absolute paths, `..`,
  symlinks and non-regular files are refused. External files use a user-consented superapp handle, with
  open-in-place or import.
- The superapp may open the pinned relay socket, but it forwards opaque frames. The miniapp runs the sync
  protocol and holds the keys. The superapp sees ciphertext, not a document.
- One shared Suite miniapp key signs desktop and mobile miniapps, and both superapps read the pin from the
  same source. A miniapp built once is installable on either; a capability only one superapp serves
  (`relay` is desktop-only) is declared optional by a miniapp that can run without it, or the miniapp is
  refused with that reason. Miniapp files are the distribution path today; a signed remote index is a
  later path, and the intent is that both are first-class once the superapp has one. The superapp itself
  updates through its OS package.

### A miniapp is a workspace package (#408, #429)

Recorded 2026-11-25.

- **`miniapps/<app>` is a workspace package, `@suite/<app>`.** Its `package.json` declares
  `"suite": { "miniapp": true }` and owns the miniapp's Vite and Vitest toolchain. pnpm installs it like
  any other workspace package, so there is still one dependency graph and one lockfile.
- **This departs from R2.2's earlier wording, "a miniapp is source, not a workspace package".** The
  source-only rule now applies to `pack/`, not to the package: `pack/` holds the manifest, `src/`,
  one Vite config, the tests and the README, and no `node_modules/` or output. The installed tree is
  `miniapps/<app>/node_modules/`, which pnpm creates and git ignores; the build output is
  `miniapps/<app>/.dev/pack`. [repo-structure.md R2.2](../../spec/repo-structure.md#2-miniapps) carries the
  amended rule.
- **Why.** `pack/` had to reach Vite, Vitest and TypeScript through the legacy shell's installed
  tree; linking it at install time was a second, invisible dependency graph that could disagree with
  the lockfile. Making the miniapp a package keeps the toolchain with the source and still keeps
  `pack/` free of generated files.
- **The app version lives with the owner.** While a shell exists the source manifest's `version`
  equals the shell's `package.json`; once the shell retires, the miniapp package owns the version and
  `miniapp-shape.mjs` reads `miniapps/<app>/package.json`.

### Shipping miniapps

The acceptance bar for a shipping desktop miniapp. A real shipping app must run as a signed miniapp with its
documents and consented export/import; Budget was the first witness. The superapp installs miniapps, and every
app has passed; its last Flatpak artifacts remain installable.

- The miniapp owns its document format. The superapp brokers bytes and never parses it, so a miniapp's schema,
  migrations and file layout stay its own.
- A one-time import of an existing document leaves the originals untouched and keeps a copy inside the
  miniapp's own scoped files. Import is not a move, and the superapp does not rewrite the source.
- The superapp owns install, routing, Home and Screens ([#314](https://github.com/mrrnbhd/suite-apps/issues/314)).
  Start is retired; a feature that belongs to the superapp does not get a second home.
- A shipping miniapp is one signed artifact for both superapps. Its transport and the capabilities a superapp
  serves may differ, but the manifest, canonical bytes and signature are shared; a miniapp that needs
  a capability only one superapp serves declares it optional or is refused with that reason. The
  desktop miniapp format does not fork here.

### Help is the offline docs reader, not a code explorer (2026-12-06)

Owner decision, 2026-12-06. Help is the offline reader for `docs/handbook` and `docs/developer`. It
replaces the three-mode explorer and the generated code index that fed it.

- **Why.** The `docs/modules` and `docs/tours` sources were removed in the Foundation slice, so the
  Modules and Tours views have had no data since; the epic's §10 target is a docs reader, not a code
  browser. A half-dead explorer the handbook still advertises is worse than no explorer.
- **What it replaces.** Browser, Modules, Tours, the code viewer, the generated tree and module data,
  the indexer and its note/tour scaffolding retire together. Help still declares the miniapp contract,
  no capability and no document.
- **The reader's data stays.** The docs sync still writes `data/docs.json` (which page opens in which
  section) and `data/handbook-search.json`; the reader fetches both. Neither is a code index.
- **The routes converge.** A page opens at `/handbook/<slug>` or `/developer/<slug>`; the section's own
  `docs/` folder is not repeated. `/explore`, `/start` and `/tours` redirect to the handbook instead of
  becoming missing pages.

### Retiring a frozen shell

Recorded 2026-11-25. Owner-approved.

A frozen app owes its last **published artifact**, not its source forever. The artifact stays
installable from the signed remote, and the shell may retire once the app's miniapp passes the
[shipping bar](#shipping-miniapps): a signed miniapp with its documents and consented export/import, proven
in a window and by a release-archive install
([#358](https://github.com/mrrnbhd/suite-apps/issues/358)).

- **Retirement is the end of a successful port, not a way to skip one.** The miniapp owns the renderer,
  document layer and generator; a shell that still owns a fact the miniapp needs is not ready.
- **The last artifact survives.** The signed remote keeps the last published ref, the same rule as the
  retired Sync app (#315). Nothing is unpublished, and a person who installed the Flatpak keeps it.
- **What moves before the directory goes.** A retirement change is one checklist:
  1. Move the shell's docs, e2e and proof specs, and its `CHANGELOG.md` into the miniapp.
  2. Update the row in `scripts/lib/pipeline.mjs`.
  3. Update `scripts/proof-of-changes.mjs`.
  4. Update `scripts/release-status.mjs`.
  5. Update the `docs-check.mjs` ignores.
  6. Update the `pnpm-workspace.yaml` globs.
  7. Update the Flatpak manifests in `packaging/flatpak/`.
  8. Update [Status](./status.md).
- **The order is Budget → Help → Planner → Canvas.** All four have run the checklist and ship as
  miniapps; Canvas was last because its shell, e2e and private packages were the largest surface.
- **A shell is retired, not erased from history.** Git keeps Canvas's pre-import history; the
  retirement removes a build path and a stale folder, not the record of what shipped.

## Identity and authentication

### Local-first auth: take the derivation, not the protocol

Recorded 2026-11-27.

Antler Browser's [Local First Auth
Specification](https://antlerbrowser.com/local-first-auth-specification) and the
[webxdc](https://webxdc.org/docs/get_started.html) documentation are read as comparisons, not bases.
The spec keeps its two normative papers; neither of these adds a clause.

- **The derivation is already ours.** Antler derives a per-origin Ed25519 key from a user-held root key
  with HKDF-SHA256 and a domain-separated label, with the origin in the `info` field. That is the shape
  `identity.miniapp` already uses (`suite/miniapp-identity/v1`, `superapps/desk/src/miniappIdentityKey.ts`,
  `superapps/go/src/contract/identity.ts`) with `(publisher id, miniapp id)` where Antler puts the origin.
  It is the construction the absent portable key (S2.8) should take: one root seed, one derived key per
  scope, and a deterministic result that survives export and import.
- **Publish vectors before trusting the derivation.** S3.4 requires a golden vector for a miniapp manifest
  and its signature, and identity has no equivalent. A portable-key change ships its own vector,
  generated from our code, not copied from a paper.
- **The scoping rules travel with the key.** A root key never signs a scope's payload; a scoped export
  is refused when imported as a root identity; an exported identity must re-derive its public half or
  be rejected. Without these, one leaked export becomes every identity a person holds.
- **`did:key` is the portable identifier, not the internal one.** When a key has to leave the device, a
  W3C `did:key` gives it a standard form. Desktop keys, miniapp keys and device ids stay base64 plus the
  SHA-256 fingerprint they already use.

Three mechanisms are refused, each because it breaks a rule this spec already has:

- **An injected `window.localFirstAuth` object** is a privileged surface in the renderer. It would
  bypass the superapp bridge and the consent tiers (S4.2) and contradicts the sandbox (S13.3). Identity is
  a superapp-mediated capability, `identity.miniapp`, and it stays one.
- **A signed JWT and a verifier backend** would need an identity service, which S1.6 rules out, and a
  two-minute bearer token is a worse fit for document sync than MLS-sealed frames and signed role
  records.
- **A second `local-first-auth-manifest.json`** would put capability policy in two documents that can
  disagree. Capabilities stay in the signed `miniapp.json` (S3.7, S4.1).

webxdc corroborates the direction rather than adding a mechanism: it outsources identity,
authentication, discovery and transport to the superapp messenger, and its miniapps have no network at
all. Its `.xdc` container is a zip, the same shape as a miniapp. It is stricter than Suite on network
access, so it is a precedent for superapp-owned identity, not a transport model to adopt.

Antler's specification is licensed CC BY-SA 4.0 and this repository is MIT, so it is cited, not
incorporated: the construction is described here in our own words and its test vectors are not copied.

A miniapp signing in to a third-party site is future work, not this change. If it is built, it is a
separate capability with superapp-owned consent, a per-origin key derived from a portable root, and
audience and expiry checks; it is never a renderer global and it relies on no service the project
operates. S2.8 stays `absent`; this records the shape, not the work.

## Retiring Start (#314)

Start was removed once the superapp installed a miniapp from the catalogue (#223, #331) and Home was the
default surface. The pieces that were still Start's moved or were dropped deliberately:

| Start responsibility | Where it went, or why it was dropped |
| --- | --- |
| Discover, install, update and remove legacy Flatpaks; update Start itself | Dropped. Flatpak owns a deployment; a retired app's last artifact stays installable, and the superapp has one `flatpak install` line with `flatpak update --user` as the update path. The superapp is not a package manager. |
| Miniapp install, update, reinstall and remove in the catalogue | Already the superapp catalogue; unchanged by the removal. |
| Cards, categories, icons, pre-release tiers and update states | The superapp's miniapp tiles and catalogue own the miniapp shape. Start's pre-release card tiers and its own update row were about Flatpak branches and a self-updating hub; both are dropped with that surface. |
| Home composition and the inline widget edit | Already in `superapps/desk/src/home.ts`; the Start copy was deleted. |
| The Screens manager (list, create, rename, duplicate, delete, set Home) | Moved to the superapp: `superapps/desk/src/screens.ts` owns the set and `screens.json`, the window exposes it, and the chrome draws the manager. The manager's rules and tests moved with it. |
| The `start.recents` widget and the document index | Dropped. Start's cross-app list was fed by scanning `~/Documents`; the superapp never opens a document path and a miniapp owns its own recents. Shipping a superapp list would require the documents-folder service the superapp does not have. |
| The Sync tab's deployment states | Dropped. It showed whether the `run.suite.sync` Flatpak was installed; no superapp surface manages a Flatpak. The relay's delivery and tray are #315; see [Retiring the Sync tray app](#retiring-the-sync-tray-app-315). |
| The Suite Help card | The superapp catalogue and Home; Help is a miniapp source, not a card Start owns. |
| `suite-start-cli` | Dropped. It existed to exercise Start's routing without a window; the superapp's `deepLink.ts` and its tests own `suite://` routing, and there is no user CLI. |
| File associations and routing | `suite://` routing is the superapp's (`deepLink.ts`); the superapp now also claims `x-scheme-handler/suite` in its desktop entry. Extension-based file routing is dropped: a miniapp owns its documents and the superapp never receives a path for one, while a frozen Flatpak registers its own MIME type. |
| Clearing the old `hub.json` | Dropped. It cleared a stale relay report in the superapp home directory; the superapp is sandboxed and never wrote that file, so it has no superapp path to clear. |
| Theme, window icon, shortcuts, folder-copy records | Dropped with the Flatpak launcher: the superapp has its own theme, icon and window, and a miniapp has no folder-copy install to reveal or forget. |

Start's own suite went with it. The rules the superapp now owns moved to the superapp's tests: the Screen-set
tests (last Screen, Home replacement, rename, duplicate, persistence) are in
`superapps/desk/src/screens.test.ts`, and `suite://` parsing already lives in
`superapps/desk/src/deepLink.test.ts`. The Flatpak card, store-channel, package-backend, folder-record,
CLI and renderer tests for Start's removed surfaces were deleted with those surfaces.

A person's Start data directory (`~/.config/suite/start`: `installs.json`, `screens/`,
`screens.json`, `dashboard.json` and `hub.json`) is orphaned. Nothing in the repository reads or writes it
after this change, and this issue explicitly rules out a migration tool. The directory is left in
place, untouched; a person may delete it. Documents the retired apps wrote under
`~/Documents/Suite` are app-owned and are not part of Start's directory, so they are unaffected.

## Retiring the Sync tray app (#315)

`run.suite.sync` stopped being a shipped artifact. It left the release table and the
`RELEASES.md`/release-body surface the way a retired app does: no row describes a build the pipeline
will publish. `status.md` keeps a row that says it is retired rather than shipped. There is no
`CODEOWNERS` file in this repository, so that surface had nothing to remove, and no release matrix
named Sync; the gate row stays, and its tests keep running.

The delivery split is deliberate:

| What stops | What stays |
| --- | --- |
| New `run.suite.sync` builds on the signed remote | `services/relay` as the protocol, the client library and the relay implementation |
| The separate tray app as the way a person runs a relay | The headless `suite-sync` CLI and the relay's store format |
| The tray's install line as the documented path | The Canvas and Planner clients, and the app gate rows that test them |
| The tray as the place sync state is shown | The superapp as the surface that carries that state |

The last published ref is the last published ref. A person who already installed it keeps what they
have and keeps updating from whatever `origin` it has; this change is about what the pipeline ships
next, not about unpublishing or removing a ref from the store.

### The relay becomes a supervised child of the superapp

Recorded 2026-11-25. Owner-approved.

Sync is a capability of the superapp, not an app a person installs. The superapp's tray absorbs the states and
controls the separate app owned: whether sync is on, the relay address, code and fingerprint, and
starting or stopping the relay. The chosen shape is a **supervised child** the superapp starts and
watches, not a module inside the superapp process.

- **The superapp owns the lifecycle.** It spawns the relay with its own store, watches its exit, applies a
  bounded restart policy, and stops it before the superapp exits. A crash is contained in the child; a
  relay restart is not a superapp restart.
- **Status crosses one IPC surface.** The superapp reads readiness, address, code, fingerprint,
  reachability and the last error over a status channel; it writes start, stop and reach changes back.
  The relay owns no UI, and the superapp parses no frame.
- **Ordering is explicit.** The superapp waits for readiness before it reports sync as available or opens
  a sync call. On shutdown it stops new work, flushes the relay's store, waits for the child to exit,
  then exits itself; a child that does not answer is killed after the bound.
- **The boundary is narrower than a module would give.** The child starts without a `documents` grant
  and with only its own store, so "the relay never reads a document" becomes an operating-system
  boundary where the platform allows one — the Flatpak sandbox on desktop, and the mobile superapp's
  process model on Android and iOS. Where the platform cannot enforce it, the same rule stays a
  code-path and test boundary. The desktop superapp is that case: a Flatpak carries no Node runtime, and
  its Electron binary cannot be its own Node under zypak, so the relay is a `worker_threads` thread
  in the superapp's process and receives only its store.
- **Frames stay opaque.** The superapp may open the pinned socket and forward bytes; the relay persists
  sealed frames and signed membership records and never receives a document handle, a path or a
  plaintext frame. A module inside the superapp was rejected because it gives the relay the superapp's crash
  domain and lets a relay bug take the superapp down.
- **State is the superapp's to show.** The superapp stores the reach choice and owns the tray surface; the
  relay reads the choice it is started with and reports status back. The relay keeps its existing
  store shape.

Implemented on 2026-11-25 in `superapps/desk` and `services/relay`:

- `services/relay/src/child.ts` is the relay entry. It takes `--store` (and optionally `--host` and
  `--port`), starts the same relay `serve` starts, and writes one JSON readiness line. `stop` closes
  the listener, console and store before it reports `stopped`; the relay refuses a document, file,
  workspace or data-root argument by name.
- `superapps/desk/src/relaySupervisor.ts` starts that entry as a `worker_threads` thread with only its
  store and a whitelisted environment, waits for readiness, applies a bounded restart policy, and
  stops it before the superapp exits. `superapps/desk/src/relayAdapter.ts` is the miniapp-facing service: one
  pinned socket to this superapp's relay, opaque frames and a tab-scoped token. The superapp never parses a
  frame.
- The relay is a thread rather than a spawned process (changed 2026-11-26). The packed superapp's
  executable is Electron, and under Flatpak it is zypak-wrapped: a child started with
  `ELECTRON_RUN_AS_NODE=1` aborts in zypak (`DetermineZygoteStrategy: Assertion failed: bus`) because
  the supervisor's whitelisted environment carries no session bus. The packaged superapp also fuses
  `runAsNode` off, so that child could not have run the relay even with one. A `worker_threads` thread
  is Node code in the superapp's process, never launches Electron, and keeps the status contract, the
  store and the no-documents rule. The thread's imports of `@suite/sync-server` ship in the app's
  asar, so the packaged superapp carries the relay instead of failing at start.
- Per-document keys, relay frame verification, the header index and gap recovery remain S7.2–S7.6
  (#304). This slice is the lifecycle and transport seam, not the document protocol.

### Android and iOS

The tray is a desktop surface. On mobile the superapp the person is using owns the presentation, with the
same composite quick capture and home-screen widget Go already has (#186, #227); there is no tray on
Android. A persistent notification that carries sync state and offers capture is an **idea, not a
requirement**: Android can pin one, and iOS cannot pin one the same way, so the two superapps would differ
deliberately. It stays in [the decisions page](./decisions.md), not in this contract.

## Build and release infrastructure

### No remote task cache, for now (#701)

Decision: the pnpm workspace graph stays the scheduler. No Nx, Turborepo or remote cache. This was
already the rule; the spike is the measurement that keeps it honest.

The 2026-12-07 incremental cuts removed the duplication a cache would have hidden (#693): one prelude
per pull request, and `canvas` and `ui` split into two stable shards. What remains is not rebuild cost:

| Stage | Where it runs | Measured |
| --- | --- | --- |
| prelude (6 package builds, shared suites, scripts) | once per pull request | 15.1s warm on this workstation |
| app rows | one job per affected row, sharded | test execution, not compilation |
| e2e | only a row that marks a suite | real browser/Electron runs |

A cache can only shorten the first line, and it is one row. The rest is tests, which a build cache
does not accelerate. Adding a remote cache would buy less than the prelude it duplicates, and would
add a dependency, a secret and a 10 GiB disk budget.

Re-measure when either becomes true: the prelude exceeds two minutes warm for two consecutive weeks,
or a second job starts consuming the same build output. Neither holds today.

### No infrastructure framework for the release (#702)

Decision: the release stays four staged GitHub Actions jobs (`prove`, `windows`, `build`, `publish`)
plus `report`. An infrastructure framework — the spike used Alchemy as the example — was not adopted.

The comparison that decided it:

| Concern | The staged workflow today | An infrastructure framework |
| --- | --- | --- |
| rerun | `gh run rerun <id> --failed` re-runs only the failed stage | needs its own state store to know what is already applied |
| secrets | environment secrets, scoped to `release`, with a separate approval job | a second secret plane to secure and audit |
| local reproduction | `node scripts/gate.mjs`, `scripts/release-suite.mjs` | requires the framework's local runtime |
| cost | GitHub Actions minutes only | Actions minutes plus a control plane to operate |
| failure mode | a job name and a log | a reconciliation loop between desired and actual |

The release is four jobs that hand each other an artifact. A reconciliation layer would be a second
way to describe the same thing, and the failure it hides is the one the split was built to expose.
Revisit if the release grows to more than one target per stage (for example a second store beside the
signed OSTree remote), where desired-state reconciliation starts to pay.

## Packaging

- Flatpak is the only Linux desktop form for Suite Desk and Canvas. Suite Planner, Suite Budget and
  Suite Help are the exceptions: their last `run.suite.planner`, `run.suite.budget` and
  `run.suite.help` Flatpaks stay published for export and existing installs, and their signed miniapps
  from the Desk catalogue are the install paths. `run.suite.sync` is retired as a shipped app (#315):
  since then, no new build is published, the signed remote keeps its last published ref, and the
  relay's code runs as a superapp capability rather than a separate app. The last published app also runs
  the CLI headlessly with `flatpak run --command=suite-sync`. There is no AppImage, Arch package,
  `deb`, `rpm` or `snap`.
- Flatpak owns a Flatpak deployment. No Suite process writes into a deployment, replaces it or offers
  an update button; `flatpak update --user` is the path. The superapp is only the writer for its own
  miniapps.
- A deployment updates from its own `origin` remote, so a copy from `suite-local` is not measured
  against the public `suite` store. Flatpak reads that origin; the superapp does not compare commits.
- The channels are `slop`, `nightly`, `preview` and `stable`, and they belong to the superapp: Suite
  Desk on the desktop and Suite Go on mobile. `slop` stays the session channel; `nightly` and
  `preview` replace `canary` and `beta`, which are refused rather than aliased. A miniapp does not
  carry a channel; when it ships as a miniapp it carries a signed version.
- Product maturity is separate from the channel: `pre-alpha`, `alpha`, `beta` and `1.0`. A
  stable-channel build can still be labeled `alpha`.
- One identity per pre-release channel. Stable keeps `run.suite.<app>`; `slop`, `nightly` and
  `preview` are `run.suite.slop.<app>`, `run.suite.nightly.<app>` and `run.suite.preview.<app>` on the
  branch of the same name. On Flatpak, Android and Windows, every channel is its own install and its
  own data root, so all four can be installed and updated side by side; on Windows stable keeps
  `%APPDATA%\Suite Desk` and each pre-release names itself for its channel. Nightly and preview moved
  from the shared `run.suite.slop` id, so an install made before #380 reinstalls once under the new
  id; no pre-release data is migrated.
  [One identity per pre-release channel](#one-identity-per-pre-release-channel-380) records the
  change.
- Suite Go carries the same channel model in its package id: `run.suite.go` for stable and
  `run.suite.slop.go`, `run.suite.nightly.go` and `run.suite.preview.go` for the pre-release channels.
  The APK is signed by a release keystore outside the repository; its certificate digest is pinned,
  and a build refuses any other certificate. The debug key is a dev-loop signature and never a public
  artifact.
- `versionCode` is the base in `app.config.json` times ten plus a fixed channel digit (stable 0,
  slop 1, nightly 2, preview 3). It increases within a channel as the base does. Each package id grows
  on its own sequence: promotion installs a second app rather than updating a shared pre-release id,
  and a lower code on one id is refused rather than made legal by an uninstall.
### Windows ships an unsigned installer (2026-12-03)

- Windows becomes a shipped row: an unsigned x64 NSIS installer, attached to the rolling release
  beside the Flatpak and the APK. [Platforms](../../spec/platforms.md) moves it from a Tier 2 zip to a
  Tier 1 installer.
- The installer carries the superapp's channel identity: `run.suite.desk` on stable and
  `run.suite.<channel>.desk` on a pre-release. The app id, product name, Start-menu entry, file name
  and runtime data root carry the channel, so the installers, shortcuts and Electron profiles sit
  side by side. Stable keeps `%APPDATA%\Suite Desk`; a pre-release names itself for its channel and
  opens `%APPDATA%\Suite Desk <Channel>` (#609).
- `superapps/desk/scripts/package-windows.mjs` builds it on the Windows runner. The release job
  silent-installs it, launches the installed app for ten seconds, writes the checksum, attests the
  bytes and uploads them for the publish job, which attaches them to the draft before publication
  and records the digest in `release-manifest.json`.
- There is no Authenticode certificate. SmartScreen warns on first run, and the
  release notes, the artifact README and the installer section say so. Authenticode is a later
  decision, not a gap hidden behind a signature claim. The local `release-suite.mjs` flow stays the
  Linux/APK workstation path.

- Canvas has run the checklist: its shell is gone and its signed miniapp is the app. Its last published
  artifact stays installable, and no new pre-release channel is published for it. Planner, Budget
  and Help are the same. Sync is retired rather than frozen: it is not on a channel and it is not a
  shipped artifact at all (#315).
- `scripts/flatpak.mjs` builds the local deployment and signs the repository summary with the store
  key; `scripts/flatpak-remote.mjs --publish` publishes the signed repository to the public
  `https://flatpak.suite.run/` store, or to `suite-dev` with `--target lan`. The last published
  `run.suite.sync` ref stays on the same remote and is not rebuilt; the relay's retired
  `sync-v<version>` tarball release stays downloadable history, and `scripts/release.mjs` now holds
  only the shared release helpers and the gate proof.
- The last `run.suite.sync` build kept its store and certificate pair under the app's own data
  directory (`$XDG_DATA_HOME/suite-sync`), not in a documents folder, and its one superapp grant outside
  the sandbox was `xdg-config/autostart` for the login entry it wrote when asked. A superapp that runs the
  relay uses the same store shape without the app's tray.
- The relay's reach is a stored choice, not a bind the build ships: `loopback` by default, `tailnet`
  when Tailscale is running, and `network` only after a confirmation — the last app's form of the
  CLI's `--trust-all-remote`. `SUITE_SYNC_BIND` overrides it for a test or a superapp unit. The superapp stores
  and shows the choice and starts the supervised worker with it;
  [The relay becomes a supervised child of the superapp](#the-relay-becomes-a-supervised-child-of-the-superapp)
  records the shape.
- A version lives in one place and the rolling release carries it; per-app tags are retired.
  [Version ownership](../how-to/release.md#version-ownership) states which file owns it.
- The Flatpak store key signs the OSTree summary. Flatpak verifies the summary and every object's
  content hash on install and update. The relay's update key signed the retired tarball's
  `SHA256SUMS`; no shipped artifact carries it any more.
- Private signing keys live outside the repository, in `~/.config/suite/keys/` or wherever
  `SUITE_KEYS_DIR` points. A public half is pinned in the source that verifies it, and
  `pnpm keys status` proves the two agree. No secret is stored in a generated directory such as
  `.dev/`: a cleanup deletes it, and the pin is left with no key able to satisfy it.
  [Manage signing keys](../how-to/manage-signing-keys.md) records the procedure.
- Linux is the published desktop platform. macOS and Windows have no signing identity.
- Android ships as a release-signed APK attached to the rolling release, on the stable or a
  pre-release channel; there is no store channel yet. The keystore lives outside the repository and
  the certificate digest is pinned, so a build refuses any other signer. The debug key is the dev
  loop only.

### Windows slop updates itself, unsigned (2026-12-04)

- **Slop is the only channel that replaces its own app.** Stable, nightly and preview keep the
  installer-over-installer path. A packaged `Suite Desk Slop` build checks GitHub's public release
  list for the newest `suite-slop-*` page that carries both `Suite-Desk-Slop-Setup-*.exe` and its
  `.sha256`. There is no signed update manifest and no Authenticode certificate: the checksum proves
  the downloaded bytes are the ones the release page serves, not who built them. SmartScreen may
  still warn, and docs say so.
- **The feed is the release page, not a second service.** A tag is
  `suite-slop-<date>-<sha7>`, and a slop page carries one app version for many pushes. The packaged
  build records its short commit and package time as `suiteRevision` and `suiteBuiltAt` in its own
  package metadata; an equal app version is newer only when the commit differs and the page was
  published after that package time. Releases order by app version, then publication time.
- **The person is asked before the restart.** The check is a local preference (`updates.json`, on by
  default, toggled in **Help → Update Automatically**). The app downloads only after a release is
  newer, refuses a missing or mismatched checksum, writes the installer under
  `<dataRoot>/updates`, then confirms the restart. The installer runs silently with
  `/S --updated --force-run` and relaunches the app. An unpackaged build, a non-Windows build, a
  non-slop channel and `SUITE_DESK_UPDATE=off` never check.
- **No account and no telemetry.** The only requests are the public release list and, when a newer
  build exists, the checksum and installer. They carry no token, install id or machine identifier.
  The network permission stays the superapp's; a miniapp has no path to the updater.
- The Windows tray is a way back to the one window, not a second chrome. Closing the window keeps the
  superapp in the tray on Windows; the tray offers Open, New Tab, Settings, the slop update controls and
  Quit. The installer also claims the `suite://` protocol and the `.suiteminiapp` and `.screen` file
  associations, and an associated file still goes through the same verified, confirmed install or
  import path as the picker.

### One identity per pre-release channel (#380)

- **The shared pre-release id is replaced.** `run.suite.slop.<app>` and `run.suite.slop.go` used to be
  one identity for slop, nightly and preview. On Flatpak, Android and Windows, each pre-release
  channel now has its own id and its own data root, so all four superapp channels install and update
  beside each other. The branch names and the channel digits do not change.
- **Slop was the one pre-release id that did not move in #380.** Its Desk id was
  then the shell form and its Go id was already `run.suite.slop.go`; the Desk
  rename later took the Desk id to `run.suite.slop.desk`. Nightly and preview
  moved to `run.suite.nightly.{desk,go}` and `run.suite.preview.{desk,go}`.
- **The move is a reinstall, once.** A nightly or preview install made before this change does not
  update into the new id; it installs once under the new id and the old card is removed by hand. No
  pre-release data is migrated: the new id starts with an empty data root, and the old data is not
  copied or renamed.
- **The versionCode rule is per package id.** Android reads the newest manifest for the APK's own
  package id and refuses a lower code; an equal code is a rebuild of the same app version on that id.
- **The Desk rename later moved all four Desk ids to `.desk`.** That is a separate identity change
  with a fresh data root; [The desktop superapp is Suite Desk](#the-desktop-superapp-is-suite-desk-335-392)
  records it.

### Slop publishes every push (#386)

- **Slop is published, not just built.** The `slop` workflow runs on every code push to `main` and
  publishes the build being worked on: `run.suite.slop.desk` on branch `slop`, the Suite Go slop
  APK, and one page per build. This replaces the older reading of D3.1 that slop was only a local
  session artifact; the spec records the new boundary.
- **The page is per commit.** The tag is `suite-slop-<YYYY.MM.DD>-<sha7>`, the APK is
  `suite-go-slop-<version>-<sha7>.apk`, and the body names the commit. A second run for the same
  commit is a no-op and never moves the tag, even on a later day. A new merge is what makes a new
  page.
- **The proof is the merge queue, not the full gate.** A slop push has no fresh gate, e2e, clean
  install, SBOM or attestation. The page says **merge-queue-proven, not full-gate-proven** so nobody
  reads it as a release. `flatpak-remote.mjs --merge-queue-proven` is accepted only with
  `--channel slop`; every other channel still needs `.dev/gate-status.json`, and a dirty tree still
  refuses.
- **No index and no Latest.** A slop publication writes only its own refs and page. It never publishes
  the miniapp catalogue index, never moves GitHub's Latest release, and never touches the stable refs;
  the remote's normal ref merge keeps every other branch in the signed summary.
- **Seven builds are kept.** `release-status.mjs --prune --channel slop --keep 7` deletes older
  published slop pages and their tags. The tag pattern is the revision shape, so a revision-less
  page is history rather than a candidate. Slop is a session channel, not release history.
- **A burst builds the tip.** The workflow's `concurrency` group cancels an in-flight slop run when a
  newer push arrives. A manual dispatch has a `publish` boolean that defaults off, so the same build
  and key path can be rehearsed without publishing.

## Reviews and release keys

- The repository has one owner account. GitHub refuses a self-approval, so a required approving
  review would deadlock every pull request and the merge queue; the `main` ruleset requires no
  approval. The review is the review-only agent, required thread resolution and the `ci` check, and
  the merge queue is the last gate. This is the recorded exception to C2.3, not a claim that a second
  person reviewed the change.
- The `approval` environment holds the reviewer for `preview` and `stable`. The `release` environment
  holds the signing keys, is restricted to `main` and release tags, and has no reviewer: a required
  reviewer there would also hold the nightly `workflow_call`, which must publish unattended. The
  boundary is the branch policy plus the approval job that must succeed before the publish job
  starts. This is the recorded exception to C9.3.
- A second account or team restores the two-person shape. Until then, neither environment pretends
  to have one.
- Actions are pinned by full commit SHA and `sha_pinning_required` is on for the repository;
  Dependabot is the only writer of those pins.
- **The reviewer runs on OpenCode Go, not DeepRelay.** The two surfaces in `ocr.yml` share one
  endpoint (`https://opencode.ai/inference/go/openai/v1`), one model id (`deepseek-v4.1-flash`) and
  one secret (`OPENCODE_API_KEY`). Go adds a requirement the previous provider did not have: every
  request carries `x-opencode-session`, or the endpoint answers `400 MissingSessionID` and no review
  happens. The workflow sends one id per run, which is what the header exists for. A provider change
  is a config edit in this file, both workflow jobs and the local `~/.opencodereview/config.json`;
  none of the three is allowed to disagree with the other two.

## Widgets and Screens

- A widget is a superapp-rendered declaration: the app says what it is called, how big it may be, which
  fields it takes and how one placement is configured. The superapp draws it with its own components.
  No app bundle, script, style or document runs in the superapp. The white paper's widget is a page a
  superapp mounts (§2.1.5, §3.1.5, §4.5); a superapp that never reads a document cannot mount that page, so
  the contract is the declarative part the model implies.
- There is one descriptor shape, used by the desktop superapp and the miniapps it renders. It is
  `{ id, title, size, capabilities, action, settings? }`, in `suite.app.json` for desktop and in a
  miniapp's `miniapp.json` for Go, validated by `@suite/contracts`. `id` is app-local lower kebab-case
  and the superapp registers it as `<app id>.<widget id>` — `planner.quick-task` — so an app cannot
  claim a superapp id. A superapp widget uses the same registry-id shape under the superapp's own app id, but it
  resolves through the superapp's own table: `desk.apps` is not an app declaration, and the registry is
  for app declarations. `size` is one of `1x1`, `1x2`, `2x1`, `2x2`, `full`. Go reuses
  this descriptor in its launcher and an Android home-screen widget is a native adapter over it; Go
  does not get a second descriptor.
- `settings` is a list of instance fields: `{ id, label, type, default?, required?, maxLength? }`,
  using the same three types as a capture field (`text`, `day`, `number`). Every instance value is a
  string, keyed by the field id. A widget without `settings` is unchanged and every manifest written
  before settings existed stays valid. The contract version moved to 1.1.0 for the additive field,
  so a manifest that uses settings declares 1.1.0 and a 1.0.0 superapp refuses the pair rather than
  meeting a key it does not know.
- One action exists in phase 1: `capture`. Its fields are declared data — id, label, type, whether
  it is required, a length ceiling — and the superapp renders inputs from them. An unknown size,
  capability or action is refused when the manifest parses, not ignored.
- A capture is typed. The superapp sends `{ widget, action: "capture", values, settings }` with one
  string per declared field and per declared setting; the app validates it against its own schema,
  writes through its own document layer and answers `{ ok, message, open? }`. A setting the superapp
  keeps but the descriptor does not declare stays on the Screen and is reported, never sent to an
  app that cannot use it. The superapp never reads or writes an app document and never holds app data.
  A malformed capture is refused with a sentence the superapp can show.
- A widget opens the full app through the existing `suite://` link when the task needs more room. It
  never embeds a second instance of the app; capture is the only write path phase 1 adds.
- A **Screen** is the superapp's own Loro document, and `@suite/screens` owns its shape. It is
  `{ format: "suite.screen", version: 2, id, name, widgets: [...] }`. The widget list is ordered and
  each entry is either a widget or a row. A widget is `{ registryId, size, settings? }`; a row is
  `{ kind: "row", size, layout: "row" | "carousel", items: [{ registryId, weight, settings? }] }`
  and may not nest. The schema is strict and accepts no code, HTML, path, document bytes or app-data
  field; that refusal is the point. The package carries no React, Electron, DOM or file IO: the superapp
  owns the path, the atomic write and the backup, and the package only produces and reads snapshots.
- A **row** is the composition primitive, not a page builder. Items declare a weight instead of a
  pixel position; the shared layout gives them relative width on a wide window and turns the row into
  one horizontal scrolling line at phone width, so two widgets never squeeze into unreadable half
  columns. A superapp that cannot draw a row flattens it to a stacked list and says so rather than
  dropping placements.
- **Home is a role**, not an app and not a fixed window. The superapp's Home is a Screen named Home with
  id `desk-home`, the first role over one descriptor table. A Screen tab is an open surface beside
  app tabs: it belongs to the superapp chrome, not to a miniapp, and no app can draw into it. A Screen can be opened from a tile, a launcher entry or an Android
  home-screen widget, and Screens do not nest inline inside other Screens.
- The Home manager is the superapp's, not an app's. It adds, removes, moves, resizes and configures
  placements, with an inline edit mode for quick reorder, resize and add. The superapp-owned Screens
  manager creates, renames, duplicates and deletes a Screen, sets Home, and exports or imports the
  portable `.screen` file. The superapp owns it; no app manages the layout, and there is no separate
  Suite Screens app. This manager moved from Start to the superapp with #314.
- A Screen owns order, size and placement. Every superapp renders the same composition responsively;
  there is no per-device placement override in v2.
- Unknown is visible. A registry id this build cannot resolve stays in the document and is drawn as
  an unknown placement with a note naming it; an unknown setting stays on the instance and is
  reported. Showing less than the Screen says, silently, is the failure this rule prevents.
  Reinstalling or updating the app brings its widget and its settings back without the person
  rebuilding the layout.
- Migration keeps a backup. A superapp that changes a Screen shape copies the old bytes aside before the
  new document replaces them; a corrupt, empty or newer file is refused whole. Start's
  `dashboard.json` migration was removed with Start (#314): its data directory was never in the
  superapp's sandbox, and this issue rules out a migration tool. The file stays where Start left it,
  untouched; see the retirement record above. Go's current home is its default Home Screen when Go
  adopts the contract.
- The Screen is portable as a `.screen` file: a Loro snapshot in a small `SUITE-SCREEN` envelope with
  its own envelope version and a canonical header (`format`, `version`, `id`, `name`, `home`,
  `payloadLength`). Export writes the current Screen version; import runs the same migration chain as
  the stored document, accepts an older version, and refuses a newer one before decoding it. A refusal
  names the next action and leaves the existing Screens and Home choice untouched. A valid import
  creates a new Screen rather than replacing an id; a file that was Home on the writer's device
  becomes Home. Sync across a person's devices is still #199; a file is a manual copy.
- The Screen is local to this superapp and device in this slice. It is not stored in an app document and
  is not owned by an app. A miniapp never reads or writes a Screen document.
- The registry is what this superapp build can draw: its own widgets plus the app widgets whose action it
  implements and whose manifest parses. A superapp that does not draw a widget leaves its entry in the
  unknown case.
- Composite layout is constrained: a row or carousel groups widgets under the same size classes, and
  its items declare a weight rather than a position. It is not a page builder and cannot place
  content outside the grid; nesting stops at one level and a row cannot contain a Screen.
- The name is **Screen**, not View, Board or Space. The Home Screen is the one named Home, and
  Screens are the set a person manages.
- Rejected: a general page builder; arbitrary app code, scripts or HTML in the superapp; a Screen owned
  by an app; synced or app-owned layouts in this slice; superapp-held app data or a superapp-side document
  cache; a descriptor that needs the app running to render; a widget bundle as a second packaging
  format; a second descriptor for Go.

## Command Surface

### The Command Surface and Composite Widget contract (#224)

Recorded 2026-11-25. Decided by the owner on 2026-11-25; implemented in #224, #225 and #226, with
Planner as the first provider. The three calls that were open are recorded in place below.

The [Command Surface epic](https://github.com/mrrnbhd/suite-apps/issues/217) puts capture, commands and
search on one superapp-owned surface, and the Composite Widget (Capture Card) reuses the same providers in
a compact card. This record fixes the contract the superapp, miniapp and UI issues
([#225](https://github.com/mrrnbhd/suite-apps/issues/225),
[#226](https://github.com/mrrnbhd/suite-apps/issues/226),
[#227](https://github.com/mrrnbhd/suite-apps/issues/227)) implement against, so none of them invents a
second grammar.

- **One surface, three modes.** Capture, Command and Search share one input. The active app is a mode,
  not an `@app` token. Universal tokens are `#tag`, `@mention` and `/command`; each token's meaning is
  app-scoped, and a miniapp may declare extra namespaced tokens. Parsing is deterministic in v1: no
  model and no network.
- **The declaration.** A provider declares one entry per command:
  - `id` — stable miniapp-local command id, dotted lower kebab-case (`planner.quick-task`), the shape
    `contributions.commands[].id` already uses.
  - `title` — one line, 1–80 characters, the primary label.
  - `subtitle` — optional second line, 1–120 characters, normally the scope or the miniapp name.
  - `keywords` — optional up to 12 lower-case strings; the deterministic matcher uses them and never
    replaces the title.
  - `icon` — optional miniapp-relative path listed in `files`; the superapp draws it in a bounded slot and
    refuses a path outside the miniapp (S3.6).
  - `scope` — `global`, `documents`, or a provider-defined scope id; what the command acts on.
  - `provider` — the miniapp-side entry or method the superapp calls; the superapp never imports it.
- **Where it lives.** The command half extends the signed `contributions.commands` entry, which
  already carried `{id, title, category?, keybinding?}`, with `subtitle?`, `keywords?`, `icon?`,
  `scope?` and `provider?`. Search, scope rows and capture answer calls rather than describe a menu
  item, so they share **one `contributions.providers` list**. Each entry is `{kind, entry, scopes?}`:
  `kind` is `commands`, `search` or `scopes`, `entry` is the miniapp-side method the superapp invokes, and
  `scopes` names the scope ids that provider serves. A provider the manifest does not list is
  refused, not called. The schema, canonical bytes and fixtures live in
  `packages/miniapp/src/contracts/commands.ts`, `packages/miniapp/src/manifest.ts` and
  [the manifest schema](../../spec/manifest.schema.json).
- **Discovery is installed miniapps plus the superapp.** The superapp lists its own commands and those of
  installed miniapps whose manifest parses and whose `commands` capability is granted (S4.6). A provider
  entry the manifest does not list is refused, not called. An app or scope this build cannot resolve
  stays visible as a named placeholder; it is never hidden.
- **Ranking is deterministic and local.** Exact title match, then prefix, then keyword match, then
  recency within the current superapp session, then title order. There is no popularity, telemetry or
  cross-app signal (S12.4). **Recency is stored, and only in the superapp session.** It is a local,
  clearable list of command ids owned by the superapp; it is not written to a profile, not keyed to an
  app, never transmitted and gone when the superapp exits. The surface offers a Clear recents action, and
  `CommandRecency` in `superapps/desk/src/commandSurface.ts` is the whole store.
- **Invocation.** The superapp sends `{commandId, scope, arguments}` over a **separate scoped `commands`
  channel**, not the document/file bridge. The miniapp validates the arguments and answers
  `{ok, message, open?}`; the superapp parses `open` as a `suite://` link before opening it. No document
  bytes cross the channel, and a miniapp may declare `commands` without `documents`. The superapp side is
  `superapps/desk/src/commandInvocation.ts`, the miniapp side is `commands.provide(entry, handler)` in
  `packages/miniapp-runtime/src/services.ts`, and the sender decides the miniapp as it does for documents
  and files.
- **Search.** A search provider returns opaque result ids plus display metadata for a query and a
  scope; the superapp aggregates and opens a result through a deep link (S5.2). The superapp never indexes
  document content (S11.3).
- **List and capture.** The scope provider answers `scopes()`, `items(scopeId, limit)`,
  `capture(scopeId, values)` and `open(scopeId, itemId?)`. The superapp caches only display rows with an
  age and offers "Open app to refresh", because a closed miniapp cannot answer; no document bytes and no
  content cache.
- **The Composite Widget is a widget, not a nested Screen.** It switches apps and scopes, lists the
  active scope, captures with "+", and stores its app/scope selection in its widget settings. It
  shares the Command Surface's provider and deterministic shorthand, and unknown apps or scopes render
  as named placeholders.
- **Go depends on the same contract.** Go's composite quick capture and the Android home-screen widget
  ([#186](https://github.com/mrrnbhd/suite-apps/issues/186),
  [#227](https://github.com/mrrnbhd/suite-apps/issues/227)) open the same scope provider; the desktop
  tray opens the Command Surface. Invocation differs by superapp; the contract does not.
- **What this does not decide.** The Go implementation of the same quick capture and home-screen
  widget ([#227](https://github.com/mrrnbhd/suite-apps/issues/227)) and the Go capture card
  ([#304](https://github.com/mrrnbhd/suite-apps/issues/304)) are later issues: the desktop superapp is
  the only implementation in this change. No markup grammar, no model and no superapp-side app data are
  introduced. The superapp lists installed miniapps whose manifest parses and whose `commands` capability
  is granted; an app or scope this build cannot resolve stays visible as a named placeholder, never
  hidden.

Implemented on 2026-11-25, end to end:

- **Declaration.** `packages/miniapp/src/contracts/commands.ts` owns the provider/command vocabulary and the
  request/response shapes. `@suite/miniapp` parses `contributions.providers` and the extended command
  entry, refuses an undeclared provider and an icon that is not a listed file, and keeps provider and
  scope order in canonical bytes. `docs/spec/manifest.schema.json`, `docs/spec/fixtures.json` and
  `packages/miniapp/src/manifest.test.ts` agree.
- **Superapp surface.** `superapps/desk/src/commandSurface.ts` discovers the superapp's own commands and installed
  miniapps' commands, ranks them, and keeps the session recency and the display-row cache.
  `superapps/desk/src/commandBroker.ts` owns consent and invocation. The chrome overlay in
  `superapps/desk/src/renderer/` has Capture, Command and Search modes, an app/scope switcher, keyboard
  selection and a Clear recents action. An unknown app or scope is drawn as a named placeholder.
- **Invocation.** `superapps/desk/src/commandInvocation.ts` is the separate scoped channel. The miniapp
  preload binds a provider with `commands.provide`; the superapp refuses a capability-less, denied,
  undeclared, closed or malformed call with a sentence.
- **Planner provider.** `miniapps/planner/pack/src/provider.ts` binds `commands` and `scopes`. Quick task
  captures through Planner's own `parseCapture` and document layer; `today` and `inbox` return row
  metadata; `open` returns `suite://planner/...`; the manifest declares the three commands and the two
  providers. A closed miniapp leaves cached rows with an age and "Open app to refresh".

## Declared, not executed

- **The miniapp declares; the superapp performs.** A cross-cutting act — a notification, a sync frame, a
  file write, a migration, an export — is a declaration the superapp reads and acts on, not something the
  miniapp does through a privileged back door. The spec already uses this verb: a miniapp *declares* its
  documents, capabilities and widgets (R2.4).
- Two tests settle any "who owns this?" question:
  1. **Can it happen while the miniapp is not running?** If yes, the superapp must be able to do it alone,
     which means the declaration carries its own payload.
  2. **Who holds the privilege?** The OS permission, the device key, the clock, the file handle and the
     store key are the superapp's. A miniapp that asks for them is asking the superapp to act on its behalf.
- Three classes, and they are not the same:

  | Class | Example | What the miniapp contributes |
  | --- | --- | --- |
  | Superapp mechanism, superapp meaning | theme, window chrome, store key | nothing; it receives the result |

  Theme is the worked example: the superapp stores the preset and brightness with its profile, offers the
  only picker, and paints every miniapp's resolved tokens. A miniapp that carried its own theme setting
  would be a second identity for the same product.
  | Superapp mechanism, miniapp meaning | sync, notifications, export, migration | the declaration: scope, payload, due time, entry point |
  | Miniapp mechanism, miniapp meaning | the editing surface, the schema, a projection body | everything; the superapp is not involved |

- **Declarative is a different word.** It describes form — a widget descriptor, a Screen, a manifest are
  data the superapp renders or validates. A declared capability usually arrives in a declarative form, but
  the two are not synonyms and neither is the standard on its own.
- **Consequence: a declaration must survive the miniapp being closed.** A reminder written at save time is
  a row the superapp can schedule at 09:00 with nothing running; a miniapp asked to format its own
  notification cannot answer, because it is not running. This is why notifications are projected, not
  performed.
- **Consequence: staleness is a real state, not an edge case.** A declaration captured yesterday may
  describe a document that has since moved. The superapp refreshes a declaration on save and on open, and
  never later — a background refresh would be the miniapp running again by another name.
- **A change notice is the superapp's, not a background miniapp.** When a document changes on disk while a
  miniapp is closed, the superapp records the change itself and hands the miniapp a pending list on its next
  start; while the miniapp is open the superapp watches and pushes ids. The miniapp never polls a directory and
  is never woken to answer a question. "The library changed" is a fact the superapp observed, not a
  projection the miniapp ran.
- **Anti-pattern.** A proxy API that lets a miniapp perform a privileged act but own the policy invisibly:
  a miniapp-side scheduler, a miniapp that formats and posts its own notification through a generic channel,
  a miniapp that runs its own backup beside the superapp's. If two copies of a policy can disagree, the
  boundary is wrong.

## Product boundary

- A document is a file the user owns. The superapp returns bytes; it never parses a document.
- No account, no telemetry, no project-operated document, sync, identity or account service. The
  signed Flatpak store is distribution only.
- Sync is a server the user runs. It persists and authenticates; it does not own the truth.
- Collaboration is a session while devices are connected. A sleeping device may be signalled, but it
  is never woken to accept document data or a write.
- A reminder is a delivery, not a subscription. On a desktop superapp the superapp keeps the rows a miniapp
  projects, so a reminder fires while the miniapp is closed and survives a superapp restart; the miniapp never
  schedules, polls or formats a notification. A denied permission is shown rather than swallowed.
  A superapp may instead hand a reminder to the platform's alarm and keep nothing, as Suite Go does; the
  miniapp declares the same rows either way.
