---
audience: developer
---

# GitHub settings

The repository settings that decide what can merge, as `gh api` reported them on 2026-12-07. This
page records them; it changes nothing. Re-read the live values with:

```sh
gh api repos/mrrnbhd/suite-apps/rulesets
gh api repos/mrrnbhd/suite-apps/rulesets/27868922
gh api repos/mrrnbhd/suite-apps/actions/permissions
gh api repos/mrrnbhd/suite-apps/actions/permissions/workflow
gh api repos/mrrnbhd/suite-apps/actions/permissions/fork-pr-contributor-approval
```

## The `main` ruleset

There is one repository ruleset, `main` (id `27868922`), enforcement `active`, condition
`~DEFAULT_BRANCH`, no excluded refs. Classic branch protection is off: `GET /branches/main/protection`
reports `Branch not protected`, so the ruleset is the only mechanism.

| Rule | Live value | What it means |
| --- | --- | --- |
| Deletion | on | `main` cannot be deleted |
| Non-fast-forward | on | no force push, no history rewrite |
| Pull request | on | every change lands through a pull request and the queue |
| Required status checks | `ci`, not strict | the `ci` job must pass; an out-of-date branch is not itself a failure |
| Merge queue | on, `MERGE` | the queue proves the exact SHA and merges with a merge commit |

The pull request rule, in full:

| Parameter | Value |
| --- | --- |
| `required_approving_review_count` | `0` |
| `dismiss_stale_reviews_on_push` | `true` |
| `require_code_owner_review` | `false` |
| `require_last_push_approval` | `false` |
| `required_review_thread_resolution` | `true` |
| `require_extra_approval_for_unattributed_changes` | `true` |
| `allowed_merge_methods` | `merge`, `squash`, `rebase` |
| `required_reviewers` | none |

Two of these matter in practice.

- **Thread resolution blocks.** An unresolved review conversation prevents the merge; resolving the
  thread is not optional housekeeping.
- **Zero approvals is deliberate.** The repository has one owner account, GitHub refuses a
  self-approval, and a required approval would deadlock every pull request and the queue entry. The
  review is the reviewer agent, thread resolution and the `ci` check. The reasoning is recorded in
  [Decisions](../reference/decisions.md#reviews-and-release-keys).

`require_extra_approval_for_unattributed_changes` is on because GitHub enables it by default on new
rulesets. It asks for one approval more than the configured count when Copilot opens a pull request
under its own identity, so at zero approvals it does nothing. It is not a second gate.

There is no bypass: `bypass_actors` is empty and `current_user_can_bypass` is `never`. The ruleset
binds the owner as well.

## The merge queue

The queue is a rule of the ruleset, not the repository's legacy `merge_queue` object, which is
unset.

| Parameter | Value | What it means |
| --- | --- | --- |
| `merge_method` | `MERGE` | the queue adds a merge commit; it does not squash or rebase |
| `grouping_strategy` | `HEADGREEN` | an entry joins a group only when its own head is green |
| `max_entries_to_build` | `5` | at most five entries build at once |
| `min_entries_to_merge` | `1` | a group of one can merge |
| `max_entries_to_merge` | `5` | at most five entries merge together |
| `min_entries_to_merge_wait_minutes` | `5` | wait this long for the group to fill |
| `check_response_timeout_minutes` | `60` | a slow check cancels the entry instead of stalling the queue |

Because the required check is `ci`, and `ci.yml` triggers on `merge_group`, the queue runs the
affected rows for the merged SHA. A check that does not run on `merge_group` would block every entry.
The aggregate job is named `ci`; renaming it would leave the ruleset waiting on a check no run
reports.

## Which checks block and which merely advise

`ci` is the only required context. Every other check is advisory: it can go red without closing the
merge button.

| Check | Blocks the merge | Why |
| --- | --- | --- |
| `ci` | yes | the aggregate job in `ci.yml`, required by the ruleset |
| `ocr` | no | the review surface; a provider failure warns and never gates |
| `ocr-main` | no | the post-merge review; `continue-on-error` is set in `ocr.yml` |
| `dependency-review` | no | evidence, deliberately absent from the aggregate's `needs` |
| `proof (<repo>)` | no | label-gated evidence for a desktop row, absent from `needs` |
| `nightly` jobs | no | scheduled verification; no pull request waits for one |

The aggregate's own `needs` list is the definition of what `ci` waits for: `detect`, `tracker`,
`fast`, `prelude`, `apps` and `e2e`. The `tracker` job fails a pull request whose body names no
`Closes #<n>` and no `no-task: <reason>`, so that rule is enforced through `ci` rather than by a
second required check. [Run the gate](./run-the-gate.md) covers what each job runs.

## The Actions policy

| Setting | Value |
| --- | --- |
| Actions enabled | `true` |
| `allowed_actions` | `all` |
| `sha_pinning_required` | `true` |
| `default_workflow_permissions` | `read` |
| Workflows may approve pull requests | `false` |
| Fork pull request approval | `all_external_contributors` |

`sha_pinning_required` is why every `uses:` carries a 40-hex commit, and the nightly hygiene job
fails a workflow or a local composite action that names a tag instead. The workflow floor stays at
`read`; a job that needs more asks for it in its own block, so a new job cannot inherit a write token
by accident.

`all_external_contributors` means a workflow run from a fork waits for a maintainer's approval, and a
fork pull request runs fast checks only until it is labelled `ci:full`.

## The OCR workflow

`ocr.yml` needs an Actions event policy (Settings → Actions → Policies) that allows
`pull_request_target`, `issue_comment`, `workflow_dispatch` and `push` for that file. GitHub blocks
`pull_request_target` by default in public repositories; the policy names the whole file, so it must
list every event the file uses even though only the pull request surface needs the exception. The
policy has no REST endpoint, so it cannot be read with `gh api`; it is verified from the runs, which
report the `pull_request_target` event on this file.

Two actor restrictions sit on top of that policy, both inside the workflow:

- **Who may ask for a review.** `/open-code-review` (or `@open-code-review`) in a comment starts a
  pass only when the author is a `MEMBER`, `OWNER` or `COLLABORATOR` and not a bot. Anyone may push
  a commit; only those associations may spend the review budget.
- **Who may run it at all.** Because of `all_external_contributors`, a fork's `pull_request_target`
  run does not start until a maintainer approves it.

The `ocr` job holds `contents: write` because `resolve_outdated` needs `resolveReviewThread`; it
never checks out the head's files. [Code review](./review.md) covers the CLI, the provider and the
budget.

## Changing one of these settings

Changing a setting is a decision, not a fix. Record it in
[Decisions](../reference/decisions.md) — the single-owner zero-approval shape, the empty bypass list
and the `ci`-only required check are already recorded there — and update the specification clause it
touches ([`docs/spec/ci.md`](../../spec/ci.md) §2) in the same change. Never edit a setting to make a
pull request go green: fix the change, or write the decision first and let the setting follow it.
