# Constraints

Last reviewed: 2026-12-05 by the Foundation slice (#631, #630).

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
| `async` | 1,414 |
| `await` | 2,618 |
| `try` / `catch` | 1,527 |
| `throw` | 870 |
| Zod import | 49 |
| Zod dependency | 7 packages |
| Suppression comment | 111 |
| Skipped test | 2 |

## Enforced with numbers

These run on every change and block a merge.

| Dimension | Rule | Checked by | Runs at |
| --- | --- | --- | --- |
| Types | Zero type errors, one root base config | `pnpm typecheck` | every edit |
| Lint | Zero errors in the gated projects, one root Biome config | `pnpm lint` | every edit |
| Architecture | The #630 package direction; no app imports another app; no Node/Electron in the miniapp runtime bridge or `@suite/ui` | `pnpm check:architecture` | every edit |
| Test layout | Tests live beside the code they prove; no `test/` or `__tests__/` test files | `pnpm check:test-layout` | every edit |
| Tests | Every suite passes | `pnpm test` | task end, CI |
| Docs | Links, anchors, paths, audiences and retired phrases | `pnpm run docs` | every edit, CI |
| Security (source) | No new secret in source | `pnpm check:security` | every edit, CI |
| Security (dependencies) | Nothing high or critical from the registry | `pnpm check:security` | CI |
| Proven build | The gate builds and runs the affected rows | `pnpm check` | CI, task end |

`pnpm check:fast` is the edit-loop subset: lint, types, architecture, floor,
test layout and docs. `pnpm check:changed` is the pull-request shape: the same
fast checks, then the affected rows' `check:full`. `pnpm check` is the full
workspace gate. CI calls these names; a person runs the same commands.

## Ratcheted (slow checks, recorded baseline)

The #630 bar holds these numbers. They are not blocking on the first Foundation
slice because no baseline exists yet; each one has an owner and an expiry, and
the direction is up, never down.

| Dimension | Rule | Checked by | Baseline | Owner | Expires |
| --- | --- | --- | --- | --- | --- |
| Changed-line coverage | ≥ 80% | `pnpm test --coverage` | not yet captured | `@suite/miniapp` | 2027-06-01 |
| Mutation score | ≥ 60% on changed files | `pnpm check:mutation` | not yet captured | `@suite/miniapp` | 2027-06-01 |
| Accessibility | Zero critical or serious axe violations | `pnpm --filter @suite/ui run test:stories` | existing suite green; lint debt below | `@suite/ui` | 2027-06-01 |
| Bundle budget | Recorded per desktop and mobile artifact; must not grow | `pnpm build` plus the release size check | recorded in the release page | `@suite/desk` | 2027-06-01 |

`pnpm test --coverage` runs each project's own suite with coverage enabled.
`pnpm check:mutation` runs Stryker on the changed shared-package files only,
using `stryker.config.json` and the root `vitest.config.mts`. A whole-tree
mutation run is not a gate; it is the nightly job when one exists.

## Architecture debt

The package direction is enforced. These existing edges predate it and are
listed in `scripts/lib/architectureDebt.mjs`; an expired edge fails the check.

| Edge | Why it exists | Owner | Expires |
| --- | --- | --- | --- |
| `@suite/superapp-runtime` → `@suite/miniapp-runtime` | Replica types move to `@suite/miniapp` in the Chat port. | `@suite/superapp-runtime` | 2027-06-01 |
| `@suite/ui` → `@suite/miniapp-runtime` | Chrome components import runtime types; the component kit moves them behind the contract. | `@suite/ui` | 2027-06-01 |
| `@suite/desk` → `@suite/sync-server` | Desk supervises the embedded relay until relay supervision moves into `@suite/superapp-runtime`. | `@suite/desk` | 2027-06-01 |

## Lint and test debt outside the blocking set

`pnpm lint` covers the projects that had a lint step in the old gate:
`@suite/miniapp`, `@suite/miniapp-runtime`, `@suite/superapp-runtime`,
`@suite/sync`, `@suite/desk`, `@suite/go` and `@suite/sync-server`. `@suite/ui`
and the miniapps have pre-existing Biome findings (mostly accessibility and
exhaustive-dependencies) and no lint step before this slice.

`pnpm lint:all` is the honest sweep over every workspace source. It is not
blocking until those findings are fixed or each is recorded with an owner. The
ratchet is: the count from `pnpm lint:all` must not grow, and a file that leaves
the debt list cannot rejoining it.

## Toolchain

- One root `tsconfig.base.json`. A package override exists only for a real
  platform or build need (React `jsx`, DOM vs Node `lib`, a build output).
- One root `biome.json`. Package configs are gone; the root config scopes the
  source globs and keeps the CSS and Playwright overrides.
- One Vitest entry, `vitest.config.mts`, plus the root `test` runner. Tests are
  `*.test.{ts,tsx}` beside the code; `test/` holds fixtures and harnesses.
- Effect 4.2.0 and `@effect/vitest` 4.2.0 are pinned exactly at the root.
  Read `node_modules/effect/AGENTS.md` before writing Effect code.
- `effect/ui` is not installed or imported in this slice. The UI stays React on
  `@suite/ui`; `effect/atom-react` is the React boundary when atoms land.
- Stryker 10.1.1 with a changed-files runner (`pnpm check:mutation`).
- No Nx, Turborepo or remote cache. The workspace graph is pnpm's.

## Exceptions

| ID | Rule | Path | Reason | Owner | Expires |
| --- | --- | --- | --- | --- | --- |
| E1 | `pnpm lint` scope | `@suite/ui`, `miniapps/*` | Pre-existing Biome findings with no lint step in the old gate; `pnpm lint:all` records the sweep. | Foundation | 2027-06-01 |
| E2 | Floor | `scripts/lib/floorDebt.json` | The existing `async`, `catch`, `throw` and Zod debt from the pre-Effect tree, recorded per file and ratcheted. | Foundation | 2027-06-01 |
