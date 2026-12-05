---
audience: developer
---

# Agent skills

Agent skills are the repository's authored procedures for coding agents: short playbooks that load
only when a task matches them. They are not always-on rules and not a documentation mirror. This
page owns the convention; the skills themselves live in `.agents/skills/`.

## What belongs where

| Content | Home |
| --- | --- |
| An invariant that applies to every change | the owning `AGENTS.md` |
| Stable narrative, rationale, or a fact to look up | `docs/` |
| A deterministic check that must pass | `scripts/`, run by the gate |
| A procedure that applies only to some tasks | a skill |
| A live external tool with state | an MCP server |

The test is whether the content should be in context every turn. If yes, it is not a skill. A skill
that restates `AGENTS.md`, a gate script, or a docs page has two homes for one fact and will drift.

## Placement

- User-level, cross-project: `~/.agents/skills/<name>/SKILL.md`.
- Repository: `.agents/skills/<name>/SKILL.md`, committed. OpenCode V2 discovers this directory
  directly; do not keep a second copy under `.opencode/` or `.commandcode/`.
- `skills-lock.json` records each project install, its source commit and its content hash. Commit it
  and restore with `npx skills install --frozen-lockfile` in CI.
- The active catalog is `.agents/skills/`. A skill under evaluation that should not load every turn
  stays outside that directory, for example in `.agents/skill-bank/`, until it is promoted. The
  current install is deliberately larger than the target; see [Cost and pruning](#cost-and-pruning).

## Authoring

- The directory name matches `name`: lowercase letters, numbers, hyphens.
- `description` says **what it does and when to use it**, with the words a person would actually
  say (verify, release, review, document layer). Keep it under ~500 characters. It is the only part
  loaded before the skill is invoked, so it is the trigger.
- Keep `SKILL.md` under 500 lines; aim for under 150. Move depth to `references/` and link it from
  the body. Put executable helpers in `scripts/` and tell the agent to run them, not read them.
- State the command, the refusal, and the reporting rule. Prefer "run X, expect Y, stop on Z" over
  prose about why.
- Link the owning page instead of restating a fact. `docs/developer/how-to/commands.md` owns commands;
  `docs/developer/reference/decisions.md` owns rules; each app's `AGENTS.md` owns its local gate.
- Use `disable-model-invocation: true` for side-effecting workflows (publish, release, fix). Use
  `user-invocable: false` for background knowledge that is not a command.
- Require an explicit owner instruction before anything signs, publishes, deletes, or rewrites
  history.

## Cost and pruning

Every installed skill's name and description loads on every turn. A catalog of twenty plausible
skills is a recurring tax and a mis-trigger risk: "deploy", "storage", or "security" will match the
wrong playbook before the repository context does.

- Keep the active catalog small. The long-term target is roughly fifteen active skills total.
- The 2026-12 refactor stack is a deliberate temporary exception: 21 repository skills plus the five
  global Orca skills. The architecture review is the prune checkpoint; do not let the temporary size
  become the new target.
- Before adding one, ask whether the task has failed twice without it.
- Remove or archive a skill that has not been invoked in a month. Archive outside the skills
  directory so it is reversible but not scanned.
- Do not install a broad vendor miniapp "just in case". Install the one skill the current work needs.

## Evaluate

Triggering is not success. For a new or changed skill:

1. Write two or three realistic prompts.
2. Run each in a fresh session with the skill on and with it off.
3. Compare whether it triggered when it should, and whether the output changed for the better.
4. Check `cmd skills list --debug` for skipped skills and duplicate names, and `/skills` for
   shadowing. A skill that collides with a built-in runs as `/skill:<name>`.

## Security

Install only from a trusted source. Read the bundled scripts and references before use. A skill can
instruct the agent to run commands, so treat it like code: no secrets, no unreviewed install script,
minimal `allowed-tools`, and no instruction to fetch and execute a remote payload.

## Current set

The repository uses OpenCode V2. Skills are instructions; hooks from Claude Code, Codex, Cursor or
Command Code manifests do not run here. Deterministic checks belong in the gate, not a prose hook.

Repository skills (21):

| Area | Skills |
| --- | --- |
| Effect | `effect-fp-skill`, `effect-ts` |
| Requirements and quality | `interview-me`, `constraint-driven-development`, `ci-cd-and-automation`, `git-workflow-and-versioning`, `debugging-and-error-recovery` |
| Security and review | `sharp-edges`, `differential-review`, `supply-chain-risk-auditor`, `agentic-actions-auditor`, `gh-cli`, `mutation-testing`, `review-walkthrough`, `open-sourcing`, `second-opinion`, `openai-gh-fix-ci`, `openai-security-threat-model` |
| Documentation | `writing-diataxis-documentation`, `humanize` |
| Design | `impeccable` |

`impeccable` is vendored under `.agents/skills/impeccable` and is the UI authority. The rest are
installed from their upstream sources and tracked in `skills-lock.json`; update them through the
skills CLI rather than by hand.

`insecure-defaults` is not installed. Trail of Bits ships it as a Claude Code plugin command with no
`SKILL.md`; it depends on Claude's `Workflow` tool and `${CLAUDE_PLUGIN_ROOT}`. Do not add a wrapper
that pretends it works in OpenCode. Use `sharp-edges`, `differential-review` and
`supply-chain-risk-auditor` until an OpenCode-native adapter exists.

`constraint-driven-development` owns the new written quality bar in `CONSTRAINTS.md`. The refactor
replaces the current `docs/spec/standards.md` bar with it; do not maintain both. Until that lands,
`docs/spec/standards.md` and the gate are the current bar.

`humanize` is an on-demand prose pass, not a standing hook. Use `--profile=docs` for documentation
and `--profile=commit` for commit messages. Edit `CONSTRAINTS.md`, `PRODUCT.md`, `DESIGN.md` and the
spec deliberately; do not let a prose pass rewrite machine or policy markdown.

User-level skills are machine-local and not listed here. The five Orca skills (`orca-cli`,
`orca-computer-use`, `orca-emulator-android`, `orca-per-workspace-env`, `orchestration`) and
`open-code-review-delegate` live in `~/.agents/skills`. The review rules for open-code-review live
in `.opencodereview/rule.json`; the local OCR wrapper is `scripts/review.mjs`.
