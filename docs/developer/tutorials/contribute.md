---
audience: developer
---

# Contribute a change

Read the owning app's `AGENTS.md` before editing its code. It is the entry point for humans and agents,
and it names the gate that app expects.

| If you change | Read first |
| --- | --- |
| Canvas | `miniapps/canvas/pack/README.md` |
| Planner | `miniapps/planner/pack/README.md` |
| Budget | `miniapps/budget/README.md` |
| Go | `superapps/go/AGENTS.md` |
| Sync | `services/relay/README.md` and `docs/` |
| Docs only | [docs/README.md](../../README.md) |

## One app per change

Shared packages are `workspace:*`. A change that needs a sibling app edited is coordinated, not made
from the other app. Do not change another app to make yours pass.

## Branch and commits

Conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`. Keep a commit to one
intent. Do not commit a lockfile from a nested app or secrets. The shared packages under `packages/*`
commit their `dist/` output on purpose: rebuild the package and check `git diff --exit-code` before
committing, and keep other `dist/` directories out of git.

## Issues

The tracker follows the shape of the work, not the other way round:

- An **epic** states an outcome and why it is next. Five of them, one per workstream: Delivery,
  Product surface, Go mobile, Trust, Debt and hygiene. Its work is sub-issues, so progress rolls up.
- A **task** is one shippable change: context, work, done-when, and the command that proves it.
- A **bug** names what happens, what should happen, and how to reproduce it.
- An **idea** is a row in the pinned Ideas issue, not an open issue competing with committed work.

Labels are `kind:epic|task|idea`, one `area:` (`delivery`, `sync`, `mobile`, `apps`, `hygiene`), and
one `priority:` from `p0` to `p3`. The epic is the phase; there are no milestones and no app state in
the tracker, which lives in each app's README and changelog.

A task that cannot name its verification command is not ready to start. A task that changes a product
claim moves the owning doc in the same change.

Two rules are enforced, because the ones written only here were not followed: eight pull requests
merged over 2026-12-05..07 and none named an issue.

- **A pull request closes a task.** `Closes #<n>` in the body, or a `no-task: <reason>` line when the
  change genuinely has none (a release bump, a dependency pin, a revert). A bare `no-task` is refused.
  The `tracker` job fails the pull request, and `ci` will not go green.
- **A task is a sub-issue of an epic.** `node scripts/tracker.mjs audit` reports any open task with no
  parent, any issue with two priorities, and any issue with no kind, in the nightly summary.

## Pull requests and review

A change lands through a branch, a pull request and a review; it does not land from a worktree
straight to `main`.

1. Branch from `main` and keep the change to one intent, with its tests and docs.
2. Open the pull request with the repository template. Name the app or package, the checks you ran,
   and the exact evidence: the command and what it printed.
3. Every pull request is reviewed by OpenCodeReview (`.github/workflows/ocr.yml`): inline comments,
   a sticky summary, and only new findings when you push again. Findings land in the security tab
   too, as SARIF, beside CodeQL. Ask for another pass with a `/open-code-review` comment.
4. The coordinator runs the owning gate on the pull request's head and enqueues it; the merge queue
   is the last check.
5. A direct push to `main` is only an explicit owner checkpoint.

A review used to be an ad hoc Orca worker, which meant six of fifteen pull requests merged with no
review at all. The automated reviewer is the default now; a person still reads a diff that touches
schema, crypto or CI, and a rebase no longer voids the review because the reviewer resolves its own
outdated threads.

GitHub Actions runs the gate: a pull request runs the rows its diff can break, `main` runs the
prelude, and the merge queue adds the e2e. The gate is the command in [Verify](#verify); a pull request
that names no command is not evidence.

## Documentation

- A behaviour change updates the page that owns the fact in the same change.
- A shape change updates [Decisions](../reference/decisions.md) and the owning page.
- Do not copy a paragraph to a second page. Link to the first.
- Do not restate a version. Link to `package.json` or the changelog.
- Run `mise exec -- node scripts/docs-check.mjs`.

## Verify

```sh
mise exec -- node scripts/gate.mjs --only <app>
```

Then the root gate when the change crosses an app or a shared package:

```sh
mise exec -- node scripts/gate.mjs
```

The per-app gates do not run Playwright. The root gate runs a row's e2e suite after the checks, under
`xvfb-run` when there is no display; `--no-e2e` skips it. No row marks one after Start's retirement.
Other Playwright suites run on request. If you ran one, say which command; a claim without a command
is not a verification.

## Records

An ADR is written once and then left alone. A later decision supersedes it and both records say so.
Never renumber or delete a record.

## Security

Report a vulnerability privately through the root [SECURITY.md](../../../SECURITY.md), never in a
public issue with details. The owning app's `SECURITY.md` keeps that surface's threat model.

## Licence

MIT. By contributing you agree the change is available under that licence.
