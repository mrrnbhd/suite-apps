---
audience: developer
---

# CI specification

Status: draft 0.2. Actions is enabled and the pipeline is three workflows. `.github/workflows/ci.yml`
maps a pull request's diff to gate rows with `scripts/affected.mjs`, runs the fast checks, and
requires the `ci` aggregator; the merge queue proves the exact SHA. It is the only verification a
change pays for. `.github/workflows/nightly.yml` runs the full fresh gate at 02:00 UTC, the platform
matrix and the repository hygiene, and publishes nothing; its proved `.dev/gate-status.json` is the
`gate-proof` artifact. `.github/workflows/release.yml` is publication only: it consumes that artifact
for the exact SHA, does not run a gate or an e2e suite, and holds the only protected environment and
signing keys. `main` on push is no longer a separate workflow; the merge queue is the trunk proof and
the nightly is the scheduled one. Start's Playwright suite left with Start (#314). Desk's row now marks the `@proof` suite, so the gate
runs one real Electron proof; a miniapp row stays out until its suite runs behind the same seam. Slop remains a
publication, not a check: a dispatch of `release.yml` with `channel: slop` publishes a
merge-queue-proven commit and runs no gate, e2e, clean install, SBOM, attestation or miniapp index
(delivery D3.1). The `main` ruleset requires the `ci` check and a merge queue (HEADGREEN grouping,
merge commits), and `ci.yml` triggers on `merge_group`. The VM gate is retired; GitHub Actions is
the full proof. The Windows/macOS/iOS matrix is live, and the iOS row is a simulator test build. The
delivery contract is [delivery.md](delivery.md); the platform matrix is
[platforms.md](platforms.md); the product contract is [superapp.md](superapp.md).

## 1. Principles

**C1.1** Trunk-based development: short-lived branches, one reviewable change per branch, and a merge
queue on `main`. No long-lived `slop`/`nightly`/`preview` branches; those are artifact channels.

**C1.2** Fast on the change, proven by the queue. A pull request gets affected checks only; a merge
queue entry gets affected checks plus affected e2e when a row marks one, and proves that exact SHA.
There is no separate `main` push workflow: the merge queue is the trunk proof, and the nightly is the
scheduled full-tree proof. The nightly keeps the full gate and matrix, and a full `--fresh` run stays
available by dispatch. The cut is measured ([#407](https://github.com/mrrnbhd/suite-apps/issues/407),
[#422](https://github.com/mrrnbhd/suite-apps/issues/422)): 88 of 94 trunk pushes were already
queue-proven SHAs, the trunk's full-tree export had 0 true catches in 56 hours, and 15 of its reds
were false — `biome check .` seeing zero files. About 1,540 job-minutes a week went to re-proving the
tree.

**C1.3** The pipeline is the same commands a person runs. CI calls `node scripts/gate.mjs`, not a
second build path. A workflow that cannot be reproduced locally is a bug.

**C1.4** Checks and builds need no secrets. Only publication needs a protected environment, OIDC or a
signing key.

**C1.5** No pull-request workflow runs untrusted code with repository write access, secrets or a
self-hosted runner. `pull_request_target` is not used to check out a fork.

## 2. Triggers and required checks

| Event | Workflow | Required |
| --- | --- | --- |
| `pull_request` (opened, synchronize, reopened, labeled) | `ci` | Yes: the `ci` aggregator |
| `merge_group` | `ci` | Yes: the `ci` aggregator; the whole-row proof for the SHA |
| `schedule` 02:00 UTC | `nightly` | No; the full fresh gate, matrix and hygiene, no publishing |
| `workflow_dispatch` | `nightly` | No; the same full proof on demand |
| `workflow_dispatch` | `release` | Environment approval for `preview`/`stable`; `nightly`/`slop` skip it |

`release` has no tag trigger: a publication creates the tag and a dispatch follows, rather than a
tag starting a build ([delivery.md](delivery.md) §0). It has no gate or e2e job: it consumes the
`gate-proof` artifact a nightly run produced for the exact SHA.

**C2.1** A merge queue is enabled on `main`; the `ci` workflow includes `merge_group`. A required check
that does not run on `merge_group` blocks every merge.

**C2.2** The only required check for a pull request is the `ci` aggregator. It reports success only
when every needed job succeeded or was skipped with a reason. A matrix job's failure fails the
aggregator.

**C2.3** `main` is protected: no direct pushes, the `ci` check, and no force push. One approving
review is required where a second reviewer exists; a single-owner repository records the substitute
in [decisions.md](../developer/reference/decisions.md#reviews-and-release-keys) rather than pretending someone
else reviewed the change. A direct push is an explicit owner checkpoint, not the normal path.

**C2.4** A pull request from a fork runs fast checks only. E2E, packaging and device jobs need a
maintainer label or an environment approval; a public fork does not get free heavy compute.

**C2.5** The owner may keep a ruleset bypass for an explicit emergency checkpoint. A bypass is a
recorded decision, not the normal path.

**C2.6** Enable the merge queue in the repository UI when the plan offers it; the `merge_group`
trigger is required. If the plan or API cannot enable it, the pull-request rule plus the required
`ci` check is the fallback, and the limitation is recorded rather than pretended.

## 3. Jobs

| Job | Runs on | What it does | Cache |
| --- | --- | --- | --- |
| `detect` | ubuntu-latest | Diff base…head, map files to projects, write the row and e2e matrices | none |
| `prelude` | ubuntu-latest | The shared build, suites and scripts row once; uploads the `dist` artifact | pnpm store |
| `fast` | ubuntu-latest | Lint, typecheck, unit, scripts/spec/docs checks; actionlint when the diff touches a workflow | pnpm store |
| `apps` | ubuntu-latest | The affected gate rows, one job per shard, `--no-e2e` per row, reusing the prelude artifact | pnpm store, Playwright |
| `e2e` | ubuntu-latest | Only the rows that mark an e2e suite, through the gate | pnpm store, Playwright |
| `nightly-gate` | ubuntu-latest | Full `node scripts/gate.mjs --fresh`; uploads `gate-proof` | pnpm store, Playwright |
| `windows-x64` | windows-latest | Electron build, unsigned installer and zip | pnpm store |
| `macos-arm64` | macos-latest | Electron build, unsigned zip | pnpm store |
| `linux-aarch64` | ubuntu-24.04-arm | Flatpak bundle, install and launch smoke | flatpak-builder cache |
| `publish` | ubuntu-latest | Sign, attest, publish, verify; consumes `gate-proof` | none |

**C3.1** `apps` is a matrix over the affected projects. A row that declares shards contributes one
job per shard, and the shards together are the row. An empty matrix is success with a “nothing
affected” note; it is not a skipped required check.

**C3.2** An `e2e` job exists only while a pipeline row marks an e2e suite. It runs on a pull request
when the affected set reaches that row, and on the merge queue. No row marks one after Start's
retirement (#314); the flag is the seam for the first superapp suite.

**C3.3** Packaging jobs build artifacts but never publish. Publication is a separate job with an
environment and a key.

**C3.4** `prelude` runs the tracked-`dist` check, the shared libraries build, every shared package
suite and the scripts row (C4.5) once per pull request, merge-queue entry and nightly, and uploads the
built package `dist` with a manifest naming the commit. An app row reuses that artifact instead of
rebuilding. A missing artifact, another commit or a missing `dist` fails the row; it never silently
rebuilds and never proceeds on an unverified artifact.

**C3.5** Every job that runs a gate row appends its repo, shard, seconds and result to the run's step
summary, so a later time reduction is measured against the previous one.

## 4. Affected selection

**C4.1** `detect` compares `base...head` and selects changed projects with pnpm's native filter:
`pnpm --filter "...[<base>]"`. The filter includes a package's dependents, so a shared-package change
reaches every consumer. The checkout uses `fetch-depth: 0` or fetches the base ref; a shallow clone
cannot resolve it.

**C4.2** A small affected helper handles the cases the filter cannot: a docs-only change, a
spec-only change, a workflow change, and a root config change. It reads the workspace graph, not a
hand-maintained app list. A missing edge is a test failure, not a silent skip.

**C4.3** A docs-only change runs `docs-check` and `docs:build`; a spec change runs `spec:check`;
a workflow change runs the workflow linter. It does not build every app.

**C4.4** The merge queue and the nightly run the whole row set; a manual `nightly` dispatch does the
same. There is no `main` push workflow re-proving the tree the queue already proved. Affected
selection is a pull-request optimization, never a release proof.

**C4.5** Before the build, the prelude runs the tracked `dist` check: no generated build output is
committed, and any tracked `dist/` path fails before the build can recreate it. The prelude then runs
every `packages/*` project that declares a `test` script, two suites at a time, so a shared package is
proved even when no app row imports it. `@suite/ui` is the exception: it is its own gate row, and
that row runs its suite. A failing shared suite names the package and stops the script checks and the
rows, as a failed libraries build does.

## 5. Gates by channel

| Channel | Checks |
| --- | --- |
| `slop` | Merge-queue proof only; no e2e; local/session artifact |
| `nightly` | Full fresh gate + platform matrix + install smoke; no publishing |
| `preview` | Nightly gate proof + human review + docs + smoke + clean install |
| `stable` | Preview proof + version/changelog/support promise + promoted artifact |

**C5.1** No e2e on `slop`. A session build that waits at the full suite is a failed channel design.

**C5.2** `preview` and `stable` require a human approval environment. The approval is the decision;
the checks are the evidence.

**C5.3** Budgets: a pull request’s fast checks target p90 under 5 minutes; a merge-queue run under
10; nightly and release under 30. A run that exceeds its budget is a bug, not a new normal.

**C5.4** Flaky tests are quarantined, not retried forever. CI uses one retry for a known transient
timeout; a test tagged `@quarantine` runs in the nightly report and does not block an agent PR.

## 6. Caching

**C6.1** Cache the pnpm store keyed by `pnpm-lock.yaml`; do not cache `node_modules` as the primary
artifact. Use `setup-node`/`pnpm` caching where it is enough.

**C6.2** Cache build outputs and Playwright browsers by lockfile and tool version. A cache miss must
produce a correct build, never a skipped step.

**C6.3** Pull-request jobs get read-only cache access (`cache-mode: read`). Only trusted `push` or
`workflow_dispatch` runs write the default-branch cache. No secret enters a cache path.

**C6.4** The repository cache is capped at 10 GB by default. A larger cap is a deliberate cost
decision, not a default.

## 7. Concurrency

**C7.1** Pull-request runs use `ci-<workflow>-<ref>` and `cancel-in-progress: true`; a new push cancels
the old run. Merge-queue runs are never cancelled by a pull-request run.

**C7.2** `main` uses a queue, not cancellation: the latest commit is the one that matters, but a
running release is not killed by a merge.

**C7.3** Publication uses a per-channel group (`publish-preview`, `publish-stable`) with no
cancellation. Two publications of the same channel never overlap.

## 8. Runners

**C8.1** Public checks and builds run on GitHub-hosted standard runners: `ubuntu-latest` (4 CPU/16 GB),
`windows-latest` (4 CPU/16 GB), `macos-latest` (3 CPU M1/7 GB), `ubuntu-24.04-arm` for Linux arm64.
Standard runners are free for public repositories.

**C8.2** Self-hosted runners are not used for pull requests on this public repository. A dedicated
publisher or a protected environment holds signing keys; it runs only on a `workflow_dispatch` or
from the nightly.

**C8.3** Revyl Proof of Changes runs as a GitHub App from `.revyl/config.yaml`, not as a workflow job.
It builds the app on a pull request, runs it on a cloud device, and posts its own checks; those checks
are evidence, not a required check in Phase 1. It uses the Revyl free plan for iOS simulator and
Android emulator sessions on nightly, preview and release candidates, not every pull request.

**C8.4** macOS runners are scarce and 3-core/7 GB on arm64. A build that needs more uses
`macos-15-intel` (4 CPU/14 GB) and records why.

## 9. Secrets and OIDC

**C9.1** Default `GITHUB_TOKEN` is read-only. A job that needs more declares the minimum
(`contents: write` for a release, `id-token: write` for OIDC, `attestations: write` for attestations).

**C9.2** AWS access uses GitHub OIDC with a role trust policy scoped to this repository, branch or
environment. No long-lived AWS key is stored.

**C9.3** Signing keys live in the `release` environment, or on the local publisher. The environment
is restricted to `main` and release tags and holds no reviewer, because the nightly publication must
run unattended; the reviewer sits on `approval`, which gates `preview` and `stable`. A single-owner
repository records that split in
[decisions.md](../developer/reference/decisions.md#reviews-and-release-keys). A pull request cannot reach
either environment.

**C9.4** Actions and reusable workflows are pinned by full commit SHA or a workflow dependency lockfile.
Dependabot updates them. A third-party action is reviewed before it is added.

**C9.5** No secret is printed, cached, uploaded as an artifact or passed to a fork. If a key is
exposed, rotate it and delete the log.

## 10. Schedules

| When | What |
| --- | --- |
| Every pull request | Affected fast checks |
| Every merge queue entry | Affected fast checks + `ci` aggregator; the proof for the SHA |
| Nightly 02:00 UTC | Full fresh gate + Windows/macOS/Linux-arm64/iOS builds + actionlint, pin audit, release-link check, delivery signals and cache cleanup; no publishing |
| Manual | `nightly` re-proof; `release` publication for nightly/preview/stable/slop |

**C10.1** A nightly failure opens or updates one issue; it does not spam a new issue per night.

**C10.2** A red `main` blocks the merge queue; the fix is a forward PR, not a direct push.

## 11. Concurrent agents

**C11.1** One task per branch/worktree. A branch names the spec clause or issue it serves; a pull
request carries its clause IDs in the body.

**C11.2** A worker runs the owning app’s `--only` gate before pushing. It does not run the full e2e
unless the task needs it; the merge queue and nightly own the full proof.

**C11.3** Shared files are hotspots: `package.json`, `pnpm-lock.yaml`, `scripts/gate.mjs`, the root
workflows, `docs/spec/README.md`. A change that touches one is small and calls it out in the PR.

**C11.4** A review-only agent comments or requests changes; it never merges. The coordinator runs the
owning gate and enqueues the pull request; the merge queue is the last check.

**C11.5** The merge queue replaces “update your branch and rerun” races. A lockfile-only conflict is
resolved by the queue’s merge commit, not by every agent rebasing.

## 12. Migration

The move to Actions happened in this order; the VM gate it replaced is retired.

1. **Enable**: turn on Actions, add branch protection/ruleset and the merge queue, land `ci` with the
   fast affected checks. The VM gate stayed required while Actions proved the same rows.
2. **Select**: add `detect` and the affected map; cache pnpm and Playwright. Measure PR time.
3. **Trunk**: add `ci` on the merge queue and `nightly`; compare the VM result with Actions on the
   same commits.
4. **Package**: add Linux/Android packaging and attestations; preview/stable environments.
5. **Matrix**: add Windows, macOS, iOS simulator and Revyl smoke.
6. **Retire**: the VM gate was removed after a month of matching results and a documented fallback.

## 13. Cost and limits

**C13.1** Standard GitHub-hosted runners are free and unlimited for public repositories. macOS is the
scarce resource; the matrix stays small. Revyl free plan has session limits; use it on nightly and
release candidates.

**C13.2** Artifacts are retained 14 days for checks and 90 days for releases. Logs are retained 30
days. A release artifact is retained as long as the release exists.

**C13.3** The pipeline does not use larger runners or paid concurrency in v1. A paid runner is a
separate decision with a monthly cap.

**C13.4** The free plan allows about 20 concurrent jobs. Keep the pull-request matrix small; the
nightly matrix can use the width. A larger matrix queues rather than fails.

## 14. Non-goals

- No pull-request self-hosted runner, no `pull_request_target` checkout.
- No signing key in a check, build or pull-request job.
- No e2e on every slop build.
- No second build path that differs from the local gate.
- No store listing or paid CI runner in v1.
