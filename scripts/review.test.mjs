/**
 * Provider-failure classification: a provider failure must never read as a
 * clean review, and a finding must never read as a provider failure.
 *
 * The classifier decides two different exit codes and two different messages,
 * and the difference is what stops a quota loop from burning the budget.
 *
 * The structural case is the important one. On a failed run the CLI writes a
 * coverage report that classifies each failed item, so the tool says whether the
 * provider was at fault — no text matching involved. The phrase list only covers
 * a failure that never produced a report.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { providerFailure } from "./review.mjs";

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
  assert.equal(providerFailure("", report(["provider"])), true);
  assert.equal(providerFailure(report(["provider"]), ""), true);
  // A mixed run still means the provider failed somewhere.
  assert.equal(providerFailure("", report(["provider", "model"])), true);
  // Every failed item blamed the model or the code: not a provider failure.
  assert.equal(providerFailure("", report(["model"])), false);
  assert.equal(providerFailure("", report(["parse"])), false);
});

test("a completed run with no failed items is not a provider failure", () => {
  const completed = JSON.stringify({
    status: "complete",
    coverage: { failed: [], completed: [{ path: "a.ts" }] },
    comments: [{ path: "a.ts", content: "this loop is unbounded" }],
  });
  assert.equal(providerFailure("", completed), false);
});

test("the report is found after a finding that is full of braces", () => {
  // Both streams carry review comments and code snippets, so the document is
  // never reliably the first thing in the text.
  const noisy =
    '{"comments":[{"content":"if (x) { y() }"}]}\n' +
    "reviewing: function f() { return { a: 1 } }\n" +
    report(["provider"]);
  assert.equal(providerFailure("", noisy), true);
  assert.equal(providerFailure(noisy, ""), true);
});

test("a failed list that names no classification falls through, not to false", () => {
  // `coverage.failed` present but unclassified is a half-read document, not
  // evidence that the provider was fine.
  const unclassified = JSON.stringify({
    status: "failed",
    coverage: { failed: [{ path: "a.ts", reason: "unknown" }] },
  });
  assert.equal(providerFailure(unclassified, ""), false);
  // …but if the same run also printed a provider refusal, that still decides.
  assert.equal(
    providerFailure(`${unclassified}\n{"type":"error","error":{"type":"MissingSessionID"}}`, ""),
    true,
  );
});

test("the structural verdict wins over the phrase list", () => {
  // A run that finished with only model or parse failures is not a provider
  // failure, even when its own findings talk about quota or credentials.
  const modelOnly = JSON.stringify({
    status: "failed",
    coverage: { failed: [{ path: "a.ts", classification: "model" }] },
    comments: [
      { path: "a.ts", content: "no quota check, and the API key leaks authentication_error" },
    ],
  });
  assert.equal(providerFailure("", modelOnly), false);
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
    "connection refused",
  ];
  for (const text of cases) {
    assert.equal(providerFailure(text, ""), true, `should be a provider failure: ${text}`);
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
    "this is not a provider problem, the parser rejects the response body",
    "Request is missing a quota check",
  ];
  for (const finding of findings) {
    const document = JSON.stringify({
      status: "failed",
      coverage: { failed: [{ path: "a.ts", classification: "model" }] },
      comments: [{ path: "a.ts", content: finding }],
    });
    assert.equal(
      providerFailure("", document),
      false,
      `a finding must print, not exit 2: ${finding}`,
    );
    // And with no report at all it is still the fallback that decides, so the
    // sentence alone must not match a phrase.
    assert.equal(providerFailure("", finding), false, `prose must not classify: ${finding}`);
  }
});

test("malformed output is not a provider failure by accident", () => {
  assert.equal(providerFailure("", "{not json"), false);
  assert.equal(providerFailure("", ""), false);
  assert.equal(providerFailure("", "{}"), false);
});
