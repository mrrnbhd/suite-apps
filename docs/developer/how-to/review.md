---
audience: developer
---

# Code review

Open Code Review (`ocr`) is the default review engine. It runs **native** OCR — deterministic file
selection, semantic bundling, rule resolution, line-level comments, coverage and resume — against
OpenCode Go's `deepseek-v4.1-flash`. The review is not the gate and never merges a change.

## Setup

`ocr` and Git >= 2.41 are required. The `ocr` CLI is installed globally; the repository does not add
it to `package.json` and does not run it in the gate.

The provider config is machine-local at `~/.opencodereview/config.json`:

| Key | Value |
| --- | --- |
| `provider` | `opencode-go` |
| `custom_providers.opencode-go.url` | `https://opencode.ai/inference/go/openai/v1` |
| `custom_providers.opencode-go.protocol` | `openai` |
| `custom_providers.opencode-go.model` | `deepseek-v4.1-flash` |
| `custom_providers.opencode-go.extra_headers` | `x-opencode-session=<a stable id>` |
| `custom_providers.opencode-go.api_key_cmd` | reads the 0600 key file at runtime |
| `effort` | `low` |
| `max_tokens` | `120000` |

Go drops the provider prefix the older endpoint needed: the model id is bare. The `x-opencode-session`
header is required — Go answers `400 MissingSessionID` without it, which reads as a provider failure
rather than a review — and one id per conversation is what it is for (routing and prompt-cache reuse).
It is not a credential.

The two config surfaces take the header in different shapes, and both are measured:

| Surface | Config | Shape |
| --- | --- | --- |
| `custom_providers.<name>.extra_headers` | this machine, `ocr config set` | `key=value` |
| `llm.extra_headers` | the `main` job's `configure` step | `key=value` |
| `llm_extra_headers` | the pull request action's input | `key=value,key=value` |

The file then stores an object; `ocr config set` is what parses the string. `.github/workflows/ocr.yml`
uses `llm.extra_headers` for the CLI job and the action input for the pull request job, so all three
send the same header name.

The key is never stored in the repository or in the OCR config. `api_key_cmd` reads
`~/.config/opencode/go-key`, a 0600 personal API key from the Console. Verify with:

```sh
ocr llm test
```

It must print `Source: provider:opencode-go`, the URL, the model, and
`✓ Tool-call round trip verified`. A failure here stops the review; check the Console's usage page
before retrying, because a 5-hour or weekly Go limit is a wait, not a fault.

## Run a review

The wrapper lives in `scripts/` and previews for free before spending:

```sh
node scripts/review.mjs --from main
node scripts/review.mjs --workspace
node scripts/review.mjs --commit <sha>
node scripts/review.mjs --workspace --print-preview
```

Rules and excludes live in `.opencodereview/rule.json`. Project rules apply per path and merge with
the built-in language rules; `exclude` keeps generated and agent paths out of the diff. Inspect a
resolution with:

```sh
ocr rules check superapps/desk/src/main.ts
```

## Token budget

| Knob | Default | Why |
| --- | --- | --- |
| `--effort` | `low` | one review round instead of two |
| `--max-tokens-budget` | 10000000 | total input+output for the run; the same cap both CI surfaces use |
| `--max-tokens` | 120000 | prompt ceiling per subtask |
| `--concurrency` | 4 | avoids bursting the provider |
| `--timeout` | 10 min | per-subtask deadline |
| `--analysis` | off | extra investigation pass |
| `ocr scan` | not used | whole-repo audit, not a pre-PR check |

Use `--effort medium` for a pre-PR or a risky change; `high` only when asked. The budget is
headroom, not a target — a lower cap does not save money, it fails every item before the review
starts. One measured local run projected 243k for a single group, which is why 200k was wrong.

A run that stops on `token_budget_reached` says so and exits 2; raise it with `--budget`. A quota or
auth failure is reported once and is never retried in a loop.

## Fallback

1. **Native OCR on OpenCode Go** — default.
2. **Delegation mode** — `ocr delegate preview` and `ocr delegate rule`, with this agent reviewing
   the diffs. Uses the superapp agent's model and tokens. Use it when the Go five-hour or weekly limit
   is spent, or the key is unavailable.
3. No review — report the failure; do not claim a review happened.

Command Code and Antigravity have no OpenAI- or Anthropic-compatible endpoint for native mode;
delegation is their path. A second provider is a config entry, not a second code path.

## Output and privacy

- JSON results: `.dev/ocr/<timestamp>.json` (gitignored).
- OCR sessions and the viewer: `~/.opencodereview/sessions/`; `ocr viewer` serves them locally.
- Both contain source excerpts. Do not publish either.
- Markdown, skills, and docs are outside OCR's extension allowlist; review those by reading them.

## CI

`.github/workflows/ocr.yml` has two surfaces:

- **Every push to `main`** reviews `github.event.before..HEAD` at `low` effort with the same 10M cap
  and uploads SARIF under the `ocr/main` category, beside CodeQL. The finding outlives the run: it
  stays in Security → Code scanning and can be dismissed there. A provider failure warns; it never
  blocks `main`.
- **Every pull request** reviews the merge-base range through the upstream action: inline comments,
  a sticky summary, `incremental` and `resolve_outdated`. A `/open-code-review` comment asks for
  another pass; only a member, owner or collaborator can trigger it.

The provider is OpenCode Go's OpenAI-compatible endpoint,
`https://opencode.ai/inference/go/openai/v1`, model `deepseek-v4.1-flash`, through the
`OPENCODE_API_KEY` repository secret. The workflow does not read any `OCR_LLM_*` secret or variable.
`llm_extra_headers` sends `x-opencode-session` built from the pull request number, so consecutive
pushes on one branch are one conversation and reuse Console's prompt cache; the `main` job keys it on
the pushed commit, because each merge reviews a different range. The action folds the header value
into its checkpoint fingerprint, so this is not a hidden input to what gets reviewed.

`pull_request_target` is blocked by default in public repositories since 2 December 2026. The
repository needs an Actions event policy (Settings → Actions → Policies) that allows
`pull_request_target`, `issue_comment`, `workflow_dispatch` and `push` for
`.github/workflows/ocr.yml`. The push surface itself is not blocked, but the policy targets the whole
file, so it must list every event the file uses. [GitHub settings](./github-settings.md#the-ocr-workflow)
records the policy and the actor restriction that goes with it.

Local pre-PR review stays available: `node scripts/review.mjs --from main`.
