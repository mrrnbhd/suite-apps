---
audience: developer
---

# Run the gate

The gate is local, and CI runs the same command. Every claim about a change being verified names the
command that produced it.

## A normal change

Start with the owning app's gate while you edit:

```sh
mise exec -- node scripts/gate.mjs --only canvas
```

Run the root gate before you commit when the change touches a shared package, more than one app, the
workspace configuration, or a script:

```sh
mise exec -- node scripts/gate.mjs
```

`--only` runs one app's checks:

```sh
mise exec -- node scripts/gate.mjs --only canvas
```

## What CI runs

CI selects rows from the diff, it does not guess: the `detect` job calls the same helper a person can
call, then each row runs the gate above.

```sh
mise exec -- node scripts/affected.mjs --base origin/main
```

A docs-only change selects no app; a shared-package change selects every app that depends on it; a
path the map does not understand selects every row. Run it before pushing to see what the pull request
will run. A row that declares shards contributes one job per shard, so `canvas` and `ui` run as two
jobs each.

The `prelude` job runs the shared build and suites once and uploads `.dev/prelude`: each built
package's `dist` plus a `prelude.json` naming the commit. Every app row downloads it and passes
`--prelude-dir .prelude`. A missing artifact or another commit fails the row rather than rebuilding
it, so every row proves the shared code the prelude job proved.

## Shared packages

Before any row, the gate checks the tracked `dist` output, builds the workspace libraries, and then
runs every `packages/*` project that declares a `test` script, two at a time. `@suite/ui` is the one
exception: its own `ui` row runs the suite. A shared suite that fails names its package and stops the
script checks and the app rows, so `main`'s prelude proves the shared code without waiting for a superapp
import.

The tracked `dist` check runs first: no generated build output is committed, and the check fails if
any `dist/` path is in the index or the commit. The build would recreate that output and hide the
failure. `pnpm check:fast` builds the shared packages before its typecheck for the same reason: a
clean checkout has no `dist` until the build makes it.

`@suite/theme` is one of the shared suites. Its test is the palette contrast check: every preset, in
both modes, holds body text to 4.5:1, focus, `border-strong`, chart marks and the section `hue-*`
marks to 3:1, and the decorative `hairline` to its documented 1.1:1 exception. A failure names the
package and the preset, for example `suite/dark: ink-faint on canvas is 4.31`. A full gate and
`--fresh` run it once; a bare `--only` row runs it too. CI runs the prelude in its own job and every
row reuses the artifact, so an affected pull request runs the palette suite once rather than once per
row. The merge queue runs the same prelude job, and the nightly runs it inside the full fresh gate.

## Shards

The two longest rows split their tests across jobs:

```sh
mise exec -- node scripts/gate.mjs --only canvas --shard 1/2
```

`--shard <index>/<count>` is Vitest's own argument. It hashes each test file's path, sorts by the
hash and slices the range, so the same file set lands in the same shard on every machine. `canvas`
and `ui` declare two shards each in `scripts/lib/pipeline.mjs`; the gate refuses `--shard` for a row
that declares none, and a count other than the declared one. The row's `test` script receives the
value as `SUITE_GATE_SHARD` and forwards it through `scripts/test-shard.mjs`. With all shards
combined the coverage is the row: no suite is skipped, and each shard prints the files and tests it
ran.

Every gate job appends its repo, shard, seconds and pass/fail to the run's step summary, so a cut is
measured before the next one is guessed.

## Release tables

The scripts row also runs `node scripts/release-status.mjs --check-readme`. It fails when the README's
generated Release and Pre-Release tables, or `RELEASES.md`'s channel, Desktop and Mobile tables,
differ from what `--write` would render. The pull-request `fast` job runs the same command, and
`.github/workflows/release.yml` runs it before it drafts a release, so a hand-edited or stale table
cannot land. [Package and release](./release.md#github-releases) owns how the tables are generated.

## Prove the commit, not the working tree

`--fresh` exports `HEAD` with `git archive`, installs from the lockfile, and runs the same order in
that clean tree:

```sh
mise exec -- node scripts/gate.mjs --fresh
```

Use it when uncommitted files could be hiding a dependency, or when you are about to publish.

`--no-e2e` skips any row marked with a Playwright suite for a quick loop. Desk marks the `@proof`
suite, so on Desk's row `--no-e2e` skips one real Electron run.

`--only <repo>` writes a status that names that repository. It is a loop, not a suite proof:
The Flatpak publisher and `release-status.mjs` refuse a publish on it, so run the full gate before a
release.

A row that marks an e2e suite launches the real Electron app, so the gate runs it under `xvfb-run`
whenever that is installed. Desk marks one, so install Xvfb or the gate reports the run as skipped
rather than passed.

## Flaky tests

A test tagged `@quarantine` is a known flake, not a silent skip. The tag belongs to a Playwright
suite; no app ships one after Start's retirement. When the first superapp suite arrives, it still runs in
the nightly and the merge queue, the merge queue sets `SUITE_QUARANTINE_SKIP=1`, and the suite's
config excludes `@quarantine` there. A second failure is a bug to fix or a test to quarantine, not a
reason to raise the retry count.

## Export retention

A passing `--fresh` run keeps its own export and the previous proof under `.suite-gate/<repo>/`, a
sibling of the checkout; older export directories are deleted once `.dev/gate-status.json` has been
written. The sibling path matters: an export under the repository's own `.dev/` matches the nested
`.dev` exclusion in the app Biome configs, so Biome ignores the entire tree. The export in use is
never removed, and tarballs or entries that do not look like a commit sha are left alone.

A failed run keeps every export, because the working tree it ran in is the evidence for the failure. A
`--dry` run deletes nothing.

## Memory

The first monorepo gate fanned out across every package and took the desktop down. Cap heavy runs:

```sh
systemd-run --user --scope -p MemoryHigh=10G -p MemoryMax=15G \
  --setenv=NODE_OPTIONS=--max-old-space-size=3072 \
  mise exec -- node scripts/gate.mjs
```

## Docs

```sh
mise exec -- node scripts/docs-check.mjs
```

Run it with any documentation change. It checks relative links, section index coverage, and retired
phrases.

## When a check fails

1. Read the exact command and the first error, not the last line of the fan-out.
2. Re-run that app's check alone.
3. If the failure is in another app, report it rather than editing that app to make this one pass.

## CI is the proof

`main` has no separate push workflow: the merge queue proves the affected rows for the exact SHA,
and the nightly keeps the full fresh gate, the platform matrix and the repository hygiene. The
`vm` remote and the `scripts/ci/` hook are retired, and `suite-dev` remains only the LAN Flatpak test
superapp. [GitHub settings](./github-settings.md) records which check is required and which only
advises.
