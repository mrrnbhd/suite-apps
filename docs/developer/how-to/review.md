---
audience: developer
---

# Code review

Open Code Review (`ocr`) is the default review engine. It runs **native** OCR — deterministic file
selection, semantic bundling, rule resolution, line-level comments, coverage and resume — against
DeepRelay's `deepseek-v4.1-flash`. The review is not the gate and never merges a change.

## Setup

`ocr` and Git >= 2.41 are required. The `ocr` CLI is installed globally; the repository does not add
it to `package.json` and does not run it in the gate.

The provider config is machine-local at `~/.opencodereview/config.json`:

| Key | Value |
| --- | --- |
| `provider` | `deeprelay` |
| `custom_providers.deeprelay.url` | `https://api.deeprelay.ai/v1` |
| `custom_providers.deeprelay.protocol` | `openai` |
| `custom_providers.deeprelay.model` | `deeprelay/deepseek-v4.1-flash` |
| `custom_providers.deeprelay.api_key_cmd` | reads the 0600 key file at runtime |
| `effort` | `low` |
| `max_tokens` | `120000` |

The key is never stored in the repository or in the OCR config. `api_key_cmd` reads
`~/.config/deeprelay/opencode-key`, the credential OpenCode already uses. Verify with:

```sh
ocr llm test
```

It must print `Source: provider:deeprelay`, the URL, the model, and
`✓ Tool-call round trip verified`. A failure here stops the review; check `deeprelay quota -o json`
and the credit balance rather than retrying.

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
| `--max-tokens-budget` | 200000 | total input+output for the run; one final round may exceed it |
| `--max-tokens` | 120000 | prompt ceiling per subtask |
| `--concurrency` | 4 | avoids bursting the provider |
| `--timeout` | 10 min | per-subtask deadline |
| `--analysis` | off | extra investigation pass |
| `ocr scan` | not used | whole-repo audit, not a pre-PR check |

Use `--effort medium --budget 400000` for a pre-PR or a risky change; `high` only when asked.
A quota or auth failure is reported once and is never retried in a loop.

## Fallback

1. **Native OCR on DeepRelay** — default.
2. **Delegation mode** — `ocr delegate preview` and `ocr delegate rule`, with this agent reviewing
   the diffs. Uses the superapp agent's model and tokens. Use it when DeepRelay quota, credit, auth, or
   provider is unavailable.
3. No review — report the failure; do not claim a review happened.

Command Code and Antigravity have no OpenAI- or Anthropic-compatible endpoint for native mode;
delegation is their path. OpenCode Go can be added as a second provider once its key is readable
outside Orca's encrypted store.

## Output and privacy

- JSON results: `.dev/ocr/<timestamp>.json` (gitignored).
- OCR sessions and the viewer: `~/.opencodereview/sessions/`; `ocr viewer` serves them locally.
- Both contain source excerpts. Do not publish either.
- Markdown, skills, and docs are outside OCR's extension allowlist; review those by reading them.

## CI

`.github/workflows/ocr.yml` has two surfaces:

- **Every push to `main`** reviews `github.event.before..HEAD` at `low` effort with a 200k cap and
  uploads SARIF under the `ocr/main` category, beside CodeQL. The finding outlives the run: it stays
  in Security → Code scanning and can be dismissed there. A provider failure warns; it never blocks
  `main`.
- **Every pull request** reviews the merge-base range through the upstream action: inline comments,
  a sticky summary, `incremental` and `resolve_outdated`. A `/open-code-review` comment asks for
  another pass; only a member, owner or collaborator can trigger it.

The provider is DeepRelay's OpenAI-compatible endpoint, `https://api.deeprelay.ai/v1`, model
`deeprelay/deepseek-v4.1-flash`, through the `DEEPRELAY_API_KEY` repository secret. The workflow does
not read any `OCR_LLM_*` secret or variable.

`pull_request_target` is blocked by default in public repositories since 2 December 2026. The
repository needs an Actions event policy (Settings → Actions → Policies) that allows
`pull_request_target`, `issue_comment`, `workflow_dispatch` and `push` for
`.github/workflows/ocr.yml`. The push surface itself is not blocked, but the policy targets the whole
file, so it must list every event the file uses. [GitHub settings](./github-settings.md#the-ocr-workflow)
records the policy and the actor restriction that goes with it.

Local pre-PR review stays available: `node scripts/review.mjs --from main`.
