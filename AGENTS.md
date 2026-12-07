# suite-apps

This is one workspace, not seven repositories. The product rules still belong to
each app:

| Before editing | Read | Gate |
| --- | --- | --- |
| `miniapps/canvas` | `miniapps/canvas/pack/README.md` | `node scripts/gate.mjs --only canvas` |
| `miniapps/planner` | `miniapps/planner/pack/README.md` | `node scripts/gate.mjs --only planner` |
| `miniapps/budget` | `miniapps/budget/README.md` and `miniapps/budget/pack/README.md` | `node scripts/gate.mjs --only budget` |
| `miniapps/help` | `miniapps/help/pack/README.md` | `node scripts/gate.mjs --only help` |
| `superapps/go` | `superapps/go/AGENTS.md` | `node scripts/gate.mjs --only go` |
| `services/relay` | `services/relay/README.md` and `docs/` | `node scripts/gate.mjs --only sync` |
| `superapps/desk` | `superapps/desk/AGENTS.md` and `README.md` | `node scripts/gate.mjs --only desk` |
| `studio` | `studio/README.md` | `node scripts/gate.mjs --only studio` |

The full gate is `node scripts/gate.mjs`; `--fresh` proves the commit rather
than the working tree. The root scripts a person and CI share are
`pnpm check:fast` (edit loop), `pnpm check:changed` (affected rows) and
`pnpm check` (full gate). Use `mise exec --` so the Node and pnpm versions pinned
in `package.json` resolve.
Every app's row runs its own checks; no row runs a shell. The gate runs a row's
e2e suite after the repository checks pass, under `xvfb-run` when there is no
display; no row marks one today, so `--no-e2e` changes nothing until the first
e2e suite.
Desktop Proof of Changes (`@proof` specs, `scripts/proof-of-changes.mjs`, and
artifact paths) is documented in
[Proof of Changes](./docs/developer/how-to/proof-of-changes.md).

CI is the independent proof: the merge queue runs the affected rows and proves
the exact SHA, `main` on push runs the prelude only to confirm the trunk SHA
resolves, and the nightly keeps the full gate. A full `--fresh` run stays
available by dispatch. The old `vm` remote, its
`scripts/ci/` hook and the `suite-dev` gate are retired; `suite-dev` remains only the LAN Flatpak test
machine.

## Publishing and archives

- `origin` is <https://github.com/mrrnbhd/suite-apps>. It is the
  renamed `suite-canvas` repository: the stars and Canvas's 0.1.0–0.1.9 releases
  moved with it. Git history holds Canvas's pre-import history; the frozen
  `legacy/` folder is gone.
- `suite-apps-1` is the bootstrap snapshot from before the rename. Do not work from it.
- `suite-dev` is archived on GitHub; this repository is its successor and owns the
  build and release scripts. `suite-go` is archived too.
- `suite-planner`, `suite-budget` and `suite-sync` are still active repositories. Desktop apps now
  ship as Flatpaks from the signed OSTree remote. `suite-sync` is retired as a shipped app (#315): the
  signed remote keeps its last published ref, and the relay is still the server's separate trust
  boundary, becoming a superapp capability.
- Archiving a repository **keeps its release assets downloadable**; it only
  stops new releases. There are no per-app `latest-linux.yml` feeds to preserve:
  the Flatpak remote is the update path. The `sync-v<version>` relay tarballs are
  retired history.

## Releases and pull requests

The signed Flatpak remote is the update path. GitHub Releases are a human mirror:
the rolling `suite-YYYY.MM.DD` release is marked Latest, and the pre-release channel pages
(`suite-nightly-*`, `suite-preview-*`, `suite-slop-*`) are history rather than candidates.
Per-app tags and releases are retired: an app's version lives in its `package.json` and the rolling
release carries it. `RELEASES.md` is generated from the same versions by
`scripts/release-status.mjs`. There is no GitHub Packages channel for the Flatpaks; a relay
container, if it ever exists, is a separate decision.

Every change lands through a branch or worktree and a pull request. A review-only agent reviews the
diff and runs headless checks; it may comment or request changes but never merges. The coordinator
runs the owning gate and enqueues the pull request; the merge queue is the last check. A direct push
to `main` is only an explicit owner checkpoint.

## Monorepo rules

- Shared packages are `workspace:*`. Never reintroduce a `git+https://…#vX`
  pin or a `link:../suite-*` path.
- A repository-root script must name its own packages. Bare `pnpm -r` now means
  every workspace project and recurses through every app. `typecheck` and
  `build` are already scoped; keep them that way.
- `@suite/desktop` is the shared Electron policy package. The superapp is the only
  Electron app left.
- One root toolchain: `tsconfig.base.json`, `biome.json` and the Vitest entry at
  the repository root. A package override is only for a real platform or build
  need (React `jsx`, DOM vs Node `lib`, a build output). Do not add a package
  Biome config or a second Vitest pattern.
- Effect 4.2.0 and `@effect/vitest` 4.2.0 are pinned exactly at the root and move
  together. Do not add a second FP utility library.
- No Nx, Turborepo or remote cache. pnpm's workspace graph is the scheduler.

## Product constraints

These still hold, from the old workspace skill:

- Local-first: no account, no telemetry, no hosted dependency; data stays in a
  user-owned file.
- `suite-budget`: no bank sync, no network client, no analytics; money is integer
  minor units.
- `suite-go`: the container never reads a document and never learns a domain
  name.
- Document truth goes through each repo's document layer; never raw Loro in a
  component, never document state in Zustand, React state or localStorage.
- Keep the renderer sandboxed (`contextIsolation`, `sandbox`, no
  `nodeIntegration`).
- Conventional commits. A decision that changes the shape updates the owning app's
  `docs/developer/reference/decisions.md`, or [Decisions](./docs/developer/reference/decisions.md)
  when it spans apps.

## Tracking the work

The tracker is the record, not a diary. A change that lands without closing its task leaves the task
open forever, which is how a tracker stops being read: between 2026-12-05 and 12-07, eight pull
requests merged and none of them named an issue. So the rules are short and `ci` enforces the first.

- **Every task is a sub-issue of an epic.** Five epics, one per workstream: Delivery (#688),
  Product surface (#703), Go mobile (#716), Trust (#722), Debt and hygiene (#727). Progress rolls up
  from sub-issues; nothing maintains a list by hand. Open a child with
  `gh issue create --parent <epic>`.
- **A pull request closes a task.** Put `Closes #<n>` in the body. The `tracker` job fails the pull
  request without it, and the `ci` aggregate will not go green. When a change genuinely has no task
  — a release bump, a dependency pin, a revert — write `no-task: <reason>` in the body. A bare
  `no-task` is refused: an exemption without a reason is the rot the rule exists to prevent.
- **One task, one mergeable change.** If a task cannot land on its own, it is not a task. #666 waited
  fifteen hours behind a one-hour fix and both were written as if independent; that is the cost.
- **Update the issue where the work stands**, not in a chat. A task that takes more than one session
  gets one comment with the current state and what is next.
- **The label set is closed**: `kind:epic|task|idea`, one `area:`, one `priority:p0..p3`. Ideas live
  as a row in the pinned Ideas issue, not as open issues competing with committed work.

`node scripts/tracker.mjs audit` reports what a person would otherwise check by hand: a task with no
epic, two priorities, or an issue with no kind. `docs/developer/tutorials/contribute.md` has the full
shape; `AGENTS.md` has the rules an agent must not break.

## Skill routing and precedence

OpenCode V2 loads the repository skills from `.agents/skills/`; the install is tracked in
`skills-lock.json`. A skill is a procedure, not a second source of product truth. When a skill and a
spec clause disagree, the spec wins until the refactor lands a deliberate replacement. OpenCode does
not run Claude Code or Codex hook manifests, so keep enforceable checks in the gate or lint.

1. **Effect v4 API truth:** once Effect is installed, `node_modules/effect/AGENTS.md` and
   `node_modules/effect/src` are the authority. `effect-fp-skill` is the architecture standard;
   follow the package when an unstable subpath example disagrees.
2. **Backend and core TypeScript:** follow `effect-fp-skill` for domain types, tagged errors,
   `Context.Service`/`Layer`, `@effect/vitest`, `production.md` and `code-review.md`. Do not mix
   Effect 3 and Effect 4.
3. **Requirements and quality bar:** use `interview-me` before a non-trivial feature.
   Read [CONSTRAINTS.md](CONSTRAINTS.md) before writing code; it is the written bar.
   Do not weaken it to make a change pass. Never weaken a check to pass.
4. **UI and design:** defer to `impeccable`, [`DESIGN.md`](DESIGN.md) and the
   [Storybook workbench](./docs/developer/how-to/storybook-workbench.md).
5. **Orchestration:** Orca owns worktrees and multi-agent coordination. Never delete an Orca-managed
   worktree by hand.
6. **CI, git and security:** use `ci-cd-and-automation`, `git-workflow-and-versioning`,
   `openai-gh-fix-ci`, and the Trail of Bits audits (`differential-review`, `sharp-edges`,
   `supply-chain-risk-auditor`, `agentic-actions-auditor`) before a high-risk merge.
7. **Docs and prose:** use `writing-diataxis-documentation` for structure and `humanize` for the
   prose pass (`--profile=docs`; `--profile=commit` for commits). Do not let a prose pass rewrite
   `CONSTRAINTS.md`, `PRODUCT.md`, `DESIGN.md` or the spec.

## Learning more about Effect

This repository uses the Effect TypeScript library (4.x, pinned exactly).

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required. If you need to
learn more about a particular Effect API or concept that the guide does not
cover, search the source in `node_modules/effect/src`. Once Effect is installed,
that package and its source are the authority over any remembered API.

## Design work

- Before any UI work, load the `impeccable` skill and read [`DESIGN.md`](DESIGN.md).
  [Design](./docs/developer/explanation/design-system.md) is the map.
- Read the [Storybook workbench](./docs/developer/how-to/storybook-workbench.md) and query the Storybook MCP
  (`docs-list`, `docs-show`) before guessing a component prop. The workbench is
  `packages/ui/.storybook` on `http://localhost:6007`.
- For free-form iteration, use [Design studio](./docs/developer/how-to/design-studio.md): the
  `studio/` Vite app is the Live target, while Storybook stays the catalog and the props source.
  Do not point Live at a shipped page or weaken a production CSP to make it work.
- Build from `@suite/ui` and `@suite/theme` tokens. A local palette, raw px font size,
  radius or shadow is a bug, not a style choice.
- A component is done with a story, an axe-green render, a `play` test where it
  interacts, and a local screenshot. Miniapps import `@suite/ui`; only Desk and Go import
  `@suite/ui/chrome`.
- Run `mise exec -- pnpm --filter @suite/ui check` and
  `mise exec -- node scripts/docs-check.mjs` for a design change.

## Documentation

- Cross-app docs live in `docs/` in three sections: `handbook/` for a person using Suite,
  `developer/` for a person changing it, and `spec/` for the normative contract. Each app keeps its
  `docs/` beside its code under `superapps/`, `miniapps/` or `services/`.
- State a fact once. Fix the page that holds it and link from the rest. Never restate a version;
  link to `package.json` or the changelog.
- Docs describe the repository as it is. A layout change is a decision in
  `docs/developer/reference/decisions.md` before a page instructs it.
- Run `node scripts/docs-check.mjs` with any docs change. Run `pnpm docs:build` when a page
  or the reader's routes move; it syncs the docs and proves the miniapp still builds.
  Canvas also runs its own `docs:check`, `docs:symbols` and `shape`.

If a change needs another app edited to work, stop and coordinate; changing a
sibling to make one app pass is not the fix.
