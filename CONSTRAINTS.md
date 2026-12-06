# Constraints

Last reviewed: 2026-12-06 by the truth slice (#630). Every number below is measured against
the tree at `62c67e3d`, not carried over from an earlier slice.

This is the written quality bar for the Suite workspace. It is the contract a
change is measured against, not an aspiration. A threshold is only real when the
`Checked by` column names a command that produces the verdict; a dimension with
a number and no command is a wish.

Do not weaken this file to make a change pass. Fix the code, or add an exception
with an owner and an expiry in the same pull request, where it is visible.

## Floor (always enforced)

These rules need no build and no browser. They catch the class of shortcut an
agent takes to get to green, and they are the half of the bar that is not judged
by this project's own tests.

| Rule | Meaning | Checked by |
| --- | --- | --- |
| No new `async` / `await` | Application code is Effect-shaped; wrap a third-party async API once at the edge. | `pnpm check:floor` |
| No new `try` / `catch` | A fallible operation carries a typed error, not a swallowed exception. | `pnpm check:floor` |
| No new `throw` | Return a `Schema.TaggedError` in the error channel. | `pnpm check:floor` |
| No new Zod | Effect `Schema` is the standard library; Zod is existing debt. | `pnpm check:floor` |
| No new suppressions | No new `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `biome-ignore`, `istanbul ignore`, `stryker disable`. | `pnpm check:floor` |
| No new skipped tests | No new `.skip(` or `.todo(` in a test file. | `pnpm check:floor` |
| No unimplemented stubs | No `throw new Error("Not implemented")`, no empty `catch {}`; both are covered by the rules above. | `pnpm check:floor` |
| This file is not weakened | Compare `CONSTRAINTS.md` at the branch point; an exception needs an owner and an expiry. | review |

The floor is ratcheted, not aspirational-even-if-red. `scripts/lib/floorDebt.json`
records every existing occurrence per file, so a new file starts at zero and an
existing file may only keep or reduce its count. Running
`pnpm check:floor` reports the total recorded debt and fails only on an increase.
Updating the baseline upward is the one change this file forbids.

Current recorded debt at this slice:

| Rule | Occurrences |
| --- | --- |
| `async` | 1,352 |
| `await` | 2,543 |
| `try` / `catch` | 1,437 |
| `throw` | 844 |
| Zod import | 2 files |
| Zod dependency | 2 packages |
| Suppression comment | 110 |
| Skipped test | 2 |

**Total recorded: 6,292.** The numbers fell because the ports paid debt down, not because
the baseline was relaxed: every miniapp's Zod is gone (`miniapps/canvas` alone had fifteen
recorded files), so the two remaining are `packages/superapp-runtime/src/envelope.ts` (a
type-only `import type { z }` used as a generic constraint) and `superapps/desk/src/spaces.ts`
(a real `z.object` schema); the two dependent packages are those same two. Re-measure with
`node scripts/floor-guard.mjs --write` and commit the result; the guard recomputes from source,
so the file cannot silently disagree with the tree.

## Enforced with numbers

These run on every change and block a merge.

| Dimension | Rule | Checked by | Runs at |
| --- | --- | --- | --- |
| Types | Zero type errors, one root base config | `pnpm typecheck` | every edit |
| Lint | Zero errors in the gated projects, one root Biome config | `pnpm lint` | every edit |
| Lint (changed files) | No new finding in any changed or new source file against `scripts/lib/lintDebt.json`; a new file starts at zero | `pnpm lint:changed` | every edit, CI |
| Architecture | The #630 package direction; no app imports another app; no Node/Electron in the miniapp runtime bridge or `@suite/ui` | `pnpm check:architecture` | every edit |
| Test layout | Tests live beside the code they prove; no `test/` or `__tests__/` test files | `pnpm check:test-layout` | every edit |
| Tests | Every suite passes | `pnpm test` | task end, CI |
| Docs | Links, anchors, paths, audiences and retired phrases | `pnpm run docs` | every edit, CI |
| Security (source) | No new secret in source | `pnpm check:security` | every edit, CI |
| Security (dependencies) | Nothing high or critical from the registry | `pnpm check:security` | CI |
| Proven build | The gate builds and runs the affected rows | `pnpm check` | CI, task end |

`pnpm check:fast` is the edit-loop subset: lint, changed-file lint, types,
architecture, floor, test layout and docs. `pnpm check:changed` is the
pull-request shape: the same fast checks, the changed-file lint and the
changed-line coverage, then the affected rows' `check:full`. `pnpm check` is the
full workspace gate. CI calls these names; a person runs the same commands.

## Ratcheted (slow checks, recorded baseline)

The #630 bar holds these numbers. The first baseline was captured on
`@suite/sync`, a small shared package with a fast suite. Each one has an owner
and an expiry, and the direction is up, never down.

| Dimension | Rule | Checked by | Baseline | Owner | Expires |
| --- | --- | --- | --- | --- | --- |
| Changed-line coverage | ≥ 80% on the lines a change adds | `pnpm check:coverage` | 89.09% lines, 87.51% statements, 83.4% branches on `@suite/sync` (project coverage); 87.52% of 721 added lines against `origin/main` on the Foundation branch | D | 2027-01-15 |
| Mutation score | ≥ 60% on changed files | `pnpm check:mutation` | 67.91% on the source-only `@suite/sync` run after adding focused `roles` and `version` tests (35 more mutants killed) | D | 2027-01-15 |
| Accessibility | Zero critical or serious axe violations | `pnpm --filter @suite/ui run test:stories` | existing suite green; lint debt below | `@suite/ui` | 2027-06-01 |
| Bundle budget | Recorded per desktop and mobile artifact; must not grow | `pnpm build` plus the release size check | recorded in the release page | `@suite/desk` | 2027-06-01 |

`pnpm test --coverage` runs each project's own suite with coverage enabled.
`pnpm check:coverage` runs `scripts/coverage-changed.mjs` over each project in
its `TARGETS` list: it runs that project's suite with V8 coverage, reads the
added line numbers from `git diff --unified=0`, and fails when fewer than 80% of
the added statement lines are covered. `--package @suite/planner` measures one
project; the measured result is what a report quotes, not a hand count. A file
the suite never loads has no coverage entry and is outside the intersection; the
project coverage number records that gap rather than counting it as covered.
`pnpm check:mutation` runs Stryker on the changed shared-package files
only, using `stryker.config.json` and `vitest.mutation.config.mts`. A whole-tree
mutation run is not a gate; it is the nightly job when one exists. The recorded
sync baseline took seven minutes, so a changed-file run is the affordable gate.

## Architecture debt

The package direction is enforced. These existing edges predate it and are
listed in `ARCHITECTURE_DEBT` inside `scripts/lib/architecture.mjs`; an expired edge fails the check.

| Edge | Why it exists | Owner | Expires |
| --- | --- | --- | --- |
| `@suite/superapp-runtime` → `@suite/miniapp-runtime` | Replica types move to `@suite/miniapp` in the Chat port. | `@suite/superapp-runtime` | 2027-06-01 |
| `@suite/ui` → `@suite/miniapp-runtime` | Chrome components import runtime types; the component kit moves them behind the contract. | `@suite/ui` | 2027-06-01 |
| `@suite/desk` → `@suite/sync-server` | Desk supervises the embedded relay until relay supervision moves into `@suite/superapp-runtime`. | `@suite/desk` | 2027-06-01 |

## Lint debt: what blocks and what ratchets

Three commands, deliberately separate:

1. `pnpm lint` is the blocking baseline on the projects that had a lint step in
   the old gate: `@suite/miniapp`, `@suite/miniapp-runtime`,
   `@suite/superapp-runtime`, `@suite/sync`, `@suite/desk`, `@suite/go` and
   `@suite/sync-server`. It must stay at zero errors.
2. `pnpm lint:changed` is the diff gate. It lints every changed or new `.ts`,
   `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` or `.cjs` file under
   `packages/`, `superapps/`, `miniapps/`, `services/` or `scripts/`, including
   new Chat files. A new file has no recorded findings, so any finding fails; an
   existing file may keep the findings in `scripts/lib/lintDebt.json` but may
   not add one. Git renames are skipped: the Foundation rename moved unchanged
   content, and those files stay in the recorded debt.
3. `pnpm lint:all` is the whole-tree ratchet. It records **683 errors and 52
   warnings** in `scripts/lib/lintDebt.json` (per file, rule and severity) and
   fails if that total or any per-file count grows. Run
   `node scripts/lint-all.mjs --write` only after fixing findings, never to hide
   a new one.

The recorded findings are mostly accessibility and exhaustive-dependencies in
`@suite/ui` and the miniapps, plus formatter/organisational drift in scripts.
They are debt, not a pass: `lint:changed` stops the next change from adding to
it, and `lint:all` reports the number on every run.

## Toolchain

- One root `tsconfig.base.json`. A package override exists only for a real
  platform or build need (React `jsx`, DOM vs Node `lib`, a build output).
- One root `biome.json`. Package configs are gone; the root config scopes the
  source globs and keeps the CSS and Playwright overrides.
- One Vitest entry, `vitest.config.mts`, plus the root `test` runner. Tests are
  `*.test.{ts,tsx}` beside the code; `test/` holds fixtures and harnesses. The
  mutation runner uses `vitest.mutation.config.mts`, scoped to the shared
  packages Stryker mutates, because the app projects are not mutation targets.
- Effect 4.2.0 and `@effect/vitest` 4.2.0 are pinned exactly at the root.
  Read `node_modules/effect/AGENTS.md` before writing Effect code.
- `effect/ui` is not installed or imported in this slice. The UI stays React on
  `@suite/ui`; `effect/atom-react` is the React boundary when atoms land.
- Stryker 10.1.1 with a changed-files runner (`pnpm check:mutation`).
- No Nx, Turborepo or remote cache. The workspace graph is pnpm's.

## Exceptions

| ID | Rule | Path | Reason | Owner | Expires |
| --- | --- | --- | --- | --- | --- |
| E1 | Lint scope | `@suite/ui`, `miniapps/*` | Pre-existing findings are recorded in `scripts/lib/lintDebt.json` (683 errors, 52 warnings). `pnpm lint` still blocks on the seven legacy-gated projects; `pnpm lint:changed` blocks any new finding in a changed or new file; `pnpm lint:all` fails if either total grows. | Foundation | 2027-06-01 |
| E2 | Floor | `scripts/lib/floorDebt.json` | The existing `async`, `catch`, `throw` and Zod debt from the pre-Effect tree, recorded per file and ratcheted. | Foundation | 2027-06-01 |
