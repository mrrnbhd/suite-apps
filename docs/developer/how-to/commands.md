---
audience: developer
---

# Commands

The toolchain is pinned in `package.json`: the Node engine and the pnpm version. `mise exec --` makes
both resolve without relying on the shell's defaults.

```sh
mise exec -- pnpm install
mise exec -- node scripts/gate.mjs
```

## The root gate

```sh
mise exec -- node scripts/gate.mjs                 # this working tree
mise exec -- node scripts/gate.mjs --only canvas
mise exec -- node scripts/gate.mjs --prelude       # libraries, their tests + script tests
mise exec -- node scripts/gate.mjs --fresh         # this commit, clean install
mise exec -- node scripts/gate.mjs --no-e2e        # skip a row marked with an e2e suite
mise exec -- node scripts/affected.mjs --base origin/main  # rows a diff selects
```

The gate checks the tracked `dist` output, builds the workspace libraries (`packages/*` and
`services/*/packages/*`) once, runs every shared package suite two at a time
(`packages/*` with a `test` script; `@suite/ui` runs in its own row), runs the root scripts' `node --test`
checks (miniapp, affected, channel, release and spec), then runs each app's own `check:full` in dependency
order. It writes `.dev/gate-status.json`. `--fresh` exports `HEAD` with `git archive`, installs from the
lockfile, and runs the same order in that clean tree. A row marked with a Playwright suite would run it
after the checks, under `xvfb-run` when there is no display; no row marks one after Start's retirement.

`--prelude` runs only that build, the library tests and the script tests, with no app row, and
records `prelude: true`
in the status file. A manual `nightly` dispatch can run it to confirm the SHA resolves; the merge
queue proved the rows and the nightly keeps the full tree. `release.mjs` refuses a status that came
from a prelude run.

CI does not run a second pipeline: `detect` calls `scripts/affected.mjs`, and each selected row calls
`node scripts/gate.mjs --only <app>`. `scripts/affected.mjs` reads the workspace graph, so a shared
package reaches every consumer; a path it does not map selects every row.

Run heavy checks under a cap so a fan-out cannot take the desktop with it:

```sh
systemd-run --user --scope -p MemoryHigh=10G -p MemoryMax=15G \
  --setenv=NODE_OPTIONS=--max-old-space-size=3072 \
  mise exec -- node scripts/gate.mjs
```

## Per-app checks

Each app owns its gate. Read `superapps/<app>/AGENTS.md` or
`miniapps/<app>/README.md` before changing code; the README repeats the short version.

| App | Command |
| --- | --- |
| Canvas | `node scripts/gate.mjs --only canvas`, `pnpm canvas:pack` |
| Planner | `pnpm check`, `pnpm verify` |
| Budget | `node scripts/gate.mjs --only budget`, `pnpm budget:pack` |
| Help | `node scripts/gate.mjs --only help`, `pnpm help:pack` |
| Sync | `pnpm check` |
| Go | `pnpm check` |

Canvas's miniapp checks its handbook source before the gate passes:

```sh
pnpm --filter @suite/canvas handbook        # rewrite articles.generated.ts
pnpm --filter @suite/canvas handbook:check  # fail when it is stale
```

The per-app gates do not run Playwright. The root gate would run a row's e2e suite after the checks,
under `xvfb-run` when there is no display; `--no-e2e` skips it. No row marks one after Start's
retirement. Other Playwright suites run when the owner asks for a run or names a milestone.

## Signing keys

```sh
pnpm keys status            # presence, fingerprint, and whether each pin accepts the key
pnpm keys status --strict   # also fail when a key is absent
pnpm keys generate miniapp     # a new miniapp signing keypair
pnpm keys generate update   # a new update signing keypair
pnpm android:key status     # the Android release certificate against its pin
pnpm android:key generate   # make the Android release keystore
```

The private halves live outside the repository, and each public half is pinned in the source that
verifies it. [Manage signing keys](./manage-signing-keys.md) has the directory, the rotation order and what
a backup has to preserve.

## Build a miniapp

```sh
mise exec -- node scripts/pack.mjs --dir <miniapp-dir> [--out <file.suiteminiapp>] \
  [--key <base64>] [--contract <n>] [--min-superapp <n>]
```

`--dir` holds the development `miniapp.json`, the HTML entry and its assets. The script hashes every
other file into the manifest, signs the canonical core with the miniapp key, and writes
`<id>-<version>.suiteminiapp` (or `--out`) with a sibling `.sha256` holding the digest and file name.
The key comes from `--key`, `$SUITE_PACK_KEY`, or `miniapp-key` in the Suite keys directory. A clean
checkout has none, and an absent, unreadable or non-matching key is refused before anything is
signed; `pnpm keys status` compares the key with the pin. Rotation is in [Manage signing
keys](./manage-signing-keys.md).

The script imports `@suite/miniapp` and `@suite/superapp-runtime` through their `dist/`, so a clean checkout
must build those two libraries first:

```sh
mise exec -- pnpm --filter @suite/miniapp build
mise exec -- pnpm --filter @suite/superapp-runtime build
```

The gate's libraries step does the same build before anything else runs.

### Build an app miniapp

```sh
mise exec -- pnpm budget:pack [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
mise exec -- pnpm planner:pack [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
mise exec -- pnpm canvas:pack [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
```

`scripts/budget-pack.mjs` builds Budget's own renderer and its prelude into
`miniapps/budget/.dev/pack`, puts the prelude in front of the app script, and signs the directory with
the pinned key. `scripts/planner-pack.mjs` builds Planner's renderer and its bridge into
`miniapps/planner/.dev/pack` and signs that directory; its entry is one module, so it needs no script
injection. `scripts/canvas-pack.mjs` builds Canvas's renderer and bridge into `miniapps/canvas/.dev/pack`
and signs that directory the same way, with Excalidraw's fonts beside the assets. All three signed
manifests carry the source manifest's `documents` declaration, so the superapp stamps the schema version
the app's core writes. The default outputs are `miniapps/budget/.dev/budget-<version>.suiteminiapp`,
`miniapps/planner/.dev/planner-<version>.suiteminiapp` and `miniapps/canvas/.dev/canvas-<version>.suiteminiapp`.
The gate runs each signed round-trip with an ephemeral key, so a clean checkout with no owner key
still proves the build and verification path.

## Releases

```sh
mise exec -- node scripts/release-suite.mjs [--publish] [--target s3|lan] [--skip-gate] [--skip-apk]
```

Packages Suite Desk, the superapp, publishes the signed Flatpak remote, refreshes the rolling release, attaches
Suite Go's APK and relinks it. Without `--publish` it prints every step and changes nothing. The
individual commands and the gate-proof rule are in [Package and
release](./release.md#release-suite-desk-the-superapp).

The Windows installer is a Windows build, not a cross-build:

```sh
mise exec -- node superapps/desk/scripts/package-windows.mjs --channel stable
```

It writes `Suite-Desk-Setup-<version>.exe` under `superapps/desk/release`; a pre-release adds its
channel to the identity and the file name. The release workflow runs it on the Windows runner and
attaches the installer to the draft; stable also attaches the same bytes as `Suite-Desk-Setup.exe`
with `Suite-Desk-Setup.exe.sha256`, the version-free alias the release table links through
`releases/latest`. The local `release-suite.mjs` flow stays Linux and Android.

Slop is a dispatch, not a push trigger: `gh workflow run release.yml -f channel=slop -f publish=true`
publishes the tip of `main`. It publishes
`run.suite.slop.desk//slop` and `suite-go-slop-<version>-<sha7>.apk` on the page
`suite-slop-<date>-<sha7>`, with the merge queue as its proof and no miniapp index; the seven newest
pages stay. [Channels](../reference/channels.md#slop-publication) states the promise.

## Delivery signals

```sh
mise exec -- node scripts/delivery-signals.mjs --since 30
```

Reads this repository's releases, Actions runs and `main` commits through `gh` and prints one table.
`--json` prints the same model as a document; `--fixture <path>` computes offline from a saved one.
Releases count per channel (`stable`, `nightly`, `preview`, `slop`) by publication date. Lead time is
the median and p90 from a nightly run's `headSha` committer date to the run's creation, so it measures
the pipeline, not an install. Change-fail is the share of completed `main` push and `merge_group` runs
of this repository's own workflows that failed, which says nothing about a red nightly or release run.
Rework is the share of non-merge `main` commits whose subject starts with `revert` or, for a `fix`,
whose changed path an earlier commit in the window also changed; it is a churn proxy, not a defect
rate. The footer of the table states each rule and each gap. The nightly workflow runs it in its
`hygiene` job and appends the table to the run summary.

## Docs

```sh
mise exec -- node scripts/docs-check.mjs
```

Checks relative links, that each `docs/` section index lists its pages, and a short list of retired
phrases. It is not part of the gate yet; run it with any documentation change.

Suite Help is the shipped documentation app: one Vite + React renderer, built as a signed miniapp and
opened by Suite Desk or Suite Go. Its Electron shell is retired. The renderer lives in
`miniapps/help/pack/src/renderer`; it shows Browser, Modules and Tours over the code index, and renders
the `docs/` pages as the **Handbook**. It is offline; the miniapp catalogue owns updates.

```sh
mise exec -- pnpm docs:index     # index every file and declaration into miniapps/help/public/data
mise exec -- pnpm docs:index:check # resolve notes, tours and generated data
mise exec -- pnpm docs:coverage  # report authored vs generated prose; never fails on a gap
mise exec -- pnpm docs:explain <node-id> # scaffold one note section in its module MDX
mise exec -- pnpm docs:dev       # generate and start the miniapp's Vite dev server
mise exec -- pnpm docs:build     # generate and build the miniapp renderer
mise exec -- pnpm docs:clean     # remove .dev, .generated and public/data
```

`docs:index` runs `miniapps/help/scripts/index-code.mjs`: every file and declaration becomes a node,
modules are package roots plus `src/` children, and config files become `config:*` modules. It writes
`miniapps/help/public/data/` and is not committed. `docs:index:check` resolves every note heading, tour
step and composed-tour target and compares the generated files with the ones on disk; it exits
nonzero on an unknown ID or stale data. It also checks that prose tours have an intro and that
interludes and overlays have content. `docs:dev` and `docs:build` also run
`miniapps/help/scripts/sync-docs.mjs`, which mirrors `docs/` into `miniapps/help/.generated/docs/` with the
frontmatter and sidebar Fumadocs expects, and writes the offline handbook search index.
`docs:coverage` reports how many modules and tours a person has reviewed (`reviewed: human`) against
the generated prose, file and symbol counts, and the largest modules with no prose.
`docs:explain <node-id>` appends a TODO section with the generated signature to the owning module
MDX; it refuses to overwrite an existing note.

`docs:dev` starts the miniapp's Vite dev server, so it is a development server rather than a gate step;
use `docs:index`, `docs:index:check`, `docs:coverage` and `docs:build` for the headless path. Suite
Help opens to the three-mode explorer, and the Handbook is the `#/handbook` route; its source paths
stay under `docs/`. The miniapp is served from `suite-pack://<container>.help/index.html` with hash
routing, so a reload stays on the same view; there is no `next start` and no loopback HTTP server.

## Merge queue

The queue proves the merge-group SHA. A green run is normally enough: enqueue once, leave the entry
alone, and the queue merges it after its batch window. Some entries have stayed at `AWAITING_CHECKS`
or `MERGEABLE` after a green run, and every recorded stall had been dequeued, re-enqueued or merged
while queued, which resets the entry and its timer
([#542](https://github.com/mrrnbhd/suite-apps/issues/542)).

1. Enqueue once. Do not dequeue, re-enqueue, or merge while the entry is queued.
2. Wait past the queue's roughly five-minute batch window, and up to about fifteen minutes.
3. If the entry still has not advanced, capture the queue entry's state with GraphQL before changing
   anything; the state is the evidence.
4. Safe recovery, only when the merge-group run for the entry is green: merge the pull request
   through the API with `merge_method=merge` and pin its head, then confirm the merge commit is the
   queue-tested SHA. Do not use this when the run is red or still running.

```sh
head="$(gh pr view <n> --json headRefOid --jq .headRefOid)"
gh api -X PUT "repos/mrrnbhd/suite-apps/pulls/<n>/merge" \
  -f merge_method=merge -f sha="$head"
gh pr view <n> --json mergeCommit --jq .mergeCommit.oid   # must equal the queue-tested SHA
```

The queue configuration and branch protection stay as they are; this is a recovery, not a second
merge path. The recorded incidents are #532, #539, #541 and #561.

## CI is the proof

The merge queue proves the affected rows for the exact SHA and the nightly keeps the full gate; there
is no `main` push workflow. The `vm` remote and `scripts/ci/` are retired; see [Run the gate](./run-the-gate.md).
