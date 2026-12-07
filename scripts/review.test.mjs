/**
 * Provider-failure classification: a provider failure must never read as a
 * clean review, and a finding must never read as a provider failure.
 *
 * The classifier decides two different exit codes and two different messages,
 * and the difference is what stops a quota loop from burning the budget.
 *
 * The structural case is the important one. The wrapper runs the CLI with
 * `--output`, so the result document is a file and the streams carry only
 * findings. A test here therefore passes that document as the third argument;
 * one that fed it on stdout would be testing a shape the wrapper never produces.
 */
import assert from "node:assert/strict";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { budgetStop, clearOutputFile, DEFAULTS, providerFailure } from "./review.mjs";

/** The repository root, the shape the sibling script tests use. */
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** A failed run's result document, shaped like the CLI's own coverage report. */
function report(classifications) {
  return JSON.stringify({
    status: "failed",
    summary: { files_reviewed: 2, comments: 0 },
    coverage: {
      failed: classifications.map((classification, index) => ({
        item_id: `item-${index}`,
        path: `src/${index}.ts`,
        classification,
        reason: "provider or subtask request failed",
      })),
    },
    comments: null,
  });
}

test("the CLI's own classification decides, not the wording", () => {
  assert.equal(providerFailure("", "", report(["provider"])), true);
  // A mixed run still means the provider failed somewhere.
  assert.equal(providerFailure("", "", report(["provider", "model"])), true);
  // Every failed item blamed the model or the code: not a provider failure.
  assert.equal(providerFailure("", "", report(["model"])), false);
  assert.equal(providerFailure("", "", report(["parse"])), false);
});

test("the document is read even when the streams are noisy", () => {
  assert.equal(
    providerFailure("warn: retrying ×3", "…reviewing 12 files…", report(["provider"])),
    true,
  );
});

test("a completed run with no failed items is not a provider failure", () => {
  const completed = JSON.stringify({
    status: "complete",
    coverage: { failed: [], completed: [{ path: "a.ts" }] },
    comments: [{ path: "a.ts", content: "this loop is unbounded" }],
  });
  assert.equal(providerFailure("", "", completed), false);
});

test("an unclassified failure falls through to the phrase list", () => {
  // `coverage.failed` present but unclassified is a half-written document, not
  // evidence that the provider was fine. Alone it decides nothing, so the
  // verdict is "not a provider failure" only because nothing else matched.
  const unclassified = JSON.stringify({
    status: "failed",
    coverage: { failed: [{ path: "a.ts", reason: "unknown" }] },
  });
  assert.equal(providerFailure("", "", unclassified), false);
  // …and when the same run also printed a provider refusal, that decides.
  assert.equal(
    providerFailure('{"type":"error","error":{"type":"MissingSessionID"}}', "", unclassified),
    true,
  );
});

test("the structural verdict wins over the phrase list", () => {
  // A run that finished with only model failures is not a provider failure,
  // even when its own findings talk about quota and credentials.
  const modelOnly = JSON.stringify({
    status: "failed",
    coverage: { failed: [{ path: "a.ts", classification: "model" }] },
    comments: [
      { path: "a.ts", content: "no quota check, and the API key leaks authentication_error" },
    ],
  });
  assert.equal(providerFailure("", "", modelOnly), false);
});

test("a crash with no report falls back to the provider's wire forms", () => {
  const cases = [
    // OpenCode Go refuses a request with no session header, and it is a 400 —
    // the one provider failure that is not a 401/403/429.
    '{"type":"error","error":{"type":"MissingSessionID","message":"Request is missing x-opencode-session"}}',
    // Go's auth refusal carries no status code: the type is the wire form.
    '{"error":{"type":"authentication_error","message":"Invalid credential"}}',
    '{"error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}',
    '{"error_class":"rate_limited","status_code":429}',
    "You have reached your spend limit",
    "credit balance is empty",
    "llm request timeout after 900s",
    // Measured: the CLI's own sentence for an endpoint that never answered.
    'llm request failed: Post "http://127.0.0.1:9/v1/chat/completions": dial tcp 127.0.0.1:9: connect: connection refused',
  ];
  for (const text of cases) {
    assert.equal(providerFailure(text, "", ""), true, `should be a provider failure: ${text}`);
  }
});

test("a finding that talks about the provider's failure modes still prints", () => {
  // Each of these is a plausible review comment on real code, in a document
  // that also happens to be shaped like a result. If any one of them flipped
  // the exit code, the review that found it would be swallowed and the run
  // would report an outage instead.
  const findings = [
    "this loop has no rate limit and no backoff",
    "this branch returns 401 before the retry, so status === 429 is unreachable",
    "the 403 path is swallowed; check res.status === 403 explicitly",
    "`invalid credential` is echoed back to the caller; it leaks the key id",
    "the unauthorized path is swallowed",
    "this is not a provider problem, the parser rejects the response body",
    "Request is missing a quota check",
  ];
  for (const finding of findings) {
    const document = JSON.stringify({
      status: "failed",
      coverage: { failed: [{ path: "a.ts", classification: "model" }] },
      comments: [{ path: "a.ts", content: finding }],
    });
    assert.equal(providerFailure("", "", document), false, `a finding must print: ${finding}`);
    // With no document at all the fallback decides, so the sentence alone must
    // not match a phrase.
    assert.equal(providerFailure("", finding, ""), false, `prose must not classify: ${finding}`);
  }
});

test("malformed or absent output is not a provider failure by accident", () => {
  assert.equal(providerFailure("", "{not json", "{not json"), false);
  assert.equal(providerFailure("", "", ""), false);
  assert.equal(providerFailure("", "", "{}"), false);
});
test("the classifier trusts the document it is handed", () => {
  // Not a guard on `main()` — that is a one-line `rmSync` and unreachable from
  // here. This pins the reason the caller has to clear a reused `--output`:
  // given a stale document, the classifier would return a provider verdict and
  // a review fault would exit 2.
  const stale = JSON.stringify({
    status: "failed",
    coverage: { failed: [{ path: "old.ts", classification: "provider" }] },
  });
  assert.equal(providerFailure("", "", stale), true);
});

test("the output cleanup refuses a directory and clears only a file", () => {
  // `--output` is a caller's path, and `rmSync(…, { recursive: true })` on a
  // typo like `--output .dev` would delete that tree. This drives the real
  // function rather than restating the rule.
  const root = mkdtempSync(join(tmpdir(), "ocr-output-"));
  // `finally`, so a failing assertion does not leak a tree in `tmpdir()` — the
  // same shape the sibling script tests use.
  try {
    // A directory is refused, and it is still there afterwards.
    const asDirectory = join(root, "out");
    mkdirSync(asDirectory);
    writeFileSync(join(asDirectory, "keep.txt"), "keep");
    const refusal = clearOutputFile(asDirectory);
    assert.match(refusal, /is a directory/);
    assert.equal(readFileSync(join(asDirectory, "keep.txt"), "utf8"), "keep");

    // A stale file is removed.
    const asFile = join(root, "findings.json");
    writeFileSync(asFile, "{}");
    assert.equal(clearOutputFile(asFile), null);
    assert.equal(lstatSync(asFile, { throwIfNoEntry: false }), undefined);

    // A path that *is* a directory, not a child of one: `--output .` resolves to
    // the working directory, and refusing it is the case that protects a repo.
    assert.match(clearOutputFile(root), /is a directory/);

    // A dangling symlink is unlinked, not followed, and a missing path is fine.
    const dangling = join(root, "dangling.json");
    symlinkSync(join(root, "gone.json"), dangling);
    assert.equal(clearOutputFile(dangling), null);
    assert.equal(lstatSync(dangling, { throwIfNoEntry: false }), undefined);
    assert.equal(clearOutputFile(join(root, "never-existed.json")), null);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("a budget stop is its own outcome, not an unknown failure", () => {
  // Measured: a 200k local default stopped every item on `token_budget_reached`
  // while `coverage` stayed empty. That must say "budget", or it reads as a
  // broken provider.
  const stopped = JSON.stringify({
    status: "failed",
    message: "Review failed: 0 finding(s); 84 of 84 selected item(s) failed.",
    warnings: [
      {
        file: ".github/actions/setup/action.yml",
        message:
          "stopped dispatch: used 7552 tokens + group estimate 235256 = projected 242808 exceeds budget 200000",
        type: "token_budget_reached",
      },
    ],
    coverage: null,
    comments: null,
  });
  assert.notEqual(budgetStop(stopped), null);
  assert.match(budgetStop(stopped).message, /exceeds budget 200000/);
  // It is not a provider failure, so the provider branch must not claim it.
  assert.equal(providerFailure("", "", stopped), false);
});

test("a run with no budget warning is not a budget stop", () => {
  const clean = JSON.stringify({ status: "complete", warnings: [], coverage: { failed: [] } });
  assert.equal(budgetStop(clean), null);
  assert.equal(budgetStop(""), null);
  assert.equal(budgetStop("not json"), null);
});

test("a budget stop counts even when the warning carries no message", () => {
  // Presence of the warning is what makes it a stop. Requiring a message used
  // to send this case to "did not finish", which named the wrong cause.
  const silent = JSON.stringify({
    status: "failed",
    warnings: [{ file: "a.ts", type: "token_budget_reached" }],
  });
  assert.notEqual(budgetStop(silent), null);
  assert.equal(budgetStop(silent).message, null);
  // An empty or non-string message is the same as none.
  for (const message of ["", "   ", 7, null]) {
    const doc = JSON.stringify({ warnings: [{ type: "token_budget_reached", message }] });
    assert.notEqual(budgetStop(doc), null, `message=${JSON.stringify(message)}`);
    assert.equal(budgetStop(doc).message, null, `message=${JSON.stringify(message)}`);
  }
});

test("a malformed warnings field says nothing instead of throwing", () => {
  // Every budget read goes through one accessor, so a truthy non-array cannot
  // reach `.find`; and the provider classifier, which reads `coverage` instead,
  // must not claim the same document. The failure path is the worst place for a
  // stack trace and the worst place to guess.
  for (const warnings of ["x", {}, 7, null, true, [7], [null], [{}], [{ type: "other" }]]) {
    const document = JSON.stringify({ status: "failed", warnings });
    assert.equal(budgetStop(document), null, `warnings=${JSON.stringify(warnings)}`);
    // The provider classifier reads the same document and must not claim it.
    assert.equal(providerFailure("", "", document), false, `warnings=${JSON.stringify(warnings)}`);
  }
});

test("the local budget and both CI surfaces cannot drift apart", () => {
  // The stop message tells an operator the default "matches CI". Nothing in the
  // script derives that, so this reads the workflow and holds the three
  // numbers together. Without it the message is a claim that can quietly age.
  const workflow = readFileSync(join(ROOT, ".github", "workflows", "ocr.yml"), "utf8");
  const declared = new Set();
  for (const match of workflow.matchAll(/max_tokens_budget:\s*"?(\d+)"?/g))
    declared.add(Number(match[1]));
  for (const match of workflow.matchAll(/--max-tokens-budget\s+(\d+)/g))
    declared.add(Number(match[1]));
  assert.ok(declared.size > 0, "ocr.yml should declare a budget");
  assert.deepEqual(
    [...declared].sort((a, b) => a - b),
    [DEFAULTS.budget],
  );
});

test("a run that hit quota is a provider fault, not a budget stop", () => {
  // Exhausted retries stop spending, so the CLI can emit both a budget warning
  // and a provider classification. The provider is the root cause; the budget
  // branch must not claim the run, or the operator raises a number that is not
  // the problem.
  const both = JSON.stringify({
    status: "failed",
    warnings: [{ type: "token_budget_reached", message: "exceeds budget 200000" }],
    coverage: { failed: [{ path: "a.ts", classification: "provider" }] },
  });
  assert.equal(providerFailure("", "", both), true);
  // The budget reader still sees its warning; the caller's order decides which
  // message wins, and this pins that both are answerable from one document.
  assert.notEqual(budgetStop(both), null);
});
