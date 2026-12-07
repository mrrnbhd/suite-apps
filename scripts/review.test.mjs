/**
 * Provider-failure classification: a provider failure must never read as a
 * clean review, and a finding must never read as a provider failure.
 *
 * The classifier decides two different exit codes and two different messages,
 * and the difference is what stops a quota loop from burning the budget. It is
 * pure, so it is pinned here rather than by a live provider.
 *
 * The negative cases matter more than the positive ones. Both streams carry the
 * review's own comments, so a needle loose enough to appear in a finding would
 * suppress that review and report a provider outage instead — the one failure
 * mode that looks like success.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { providerFailure } from "./review.mjs";

test("the provider's own refusals are provider failures", () => {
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
    '{"coverage":{"failed":[{"reason":"provider or subtask request failed"}]}}',
  ];
  for (const text of cases) {
    assert.equal(providerFailure(text, ""), true, `stderr should be a provider failure: ${text}`);
  }
});

test("stdout is read too, because the CLI splits its report", () => {
  const stdout =
    '{"retry_report":{"requests":[{"outcome":"failed","error_class":"rate_limited"}]}}';
  assert.equal(providerFailure("", stdout), true);
  assert.equal(providerFailure(stdout, ""), true);
});

test("a review finding is not a provider failure", () => {
  const cases = [
    '{"status":"failed","coverage":{"failed":[],"completed":[{"path":"a.ts"}]}}',
    "OCR review failed for a reason other than the provider.",
    '{"comments":[{"path":"a.ts","content":"this loop is unbounded"}]}',
    "",
  ];
  for (const text of cases) {
    assert.equal(providerFailure(text, ""), false, `should not be a provider failure: ${text}`);
  }
});

test("an unfamiliar provider body lands in the ambiguous branch, not the wrong one", () => {
  // The classifier cannot be complete: a provider can add an error type
  // tomorrow. What it must never do is call a finding a provider failure, so an
  // unknown body is false here and `main` reports "did not finish" — which names
  // both possibilities instead of guessing one.
  const unknown = '{"error":{"type":"SomeNewErrorType","message":"upstream unavailable"}}';
  assert.equal(providerFailure("", unknown), false);
  const plain400 = "400 Bad Request";
  assert.equal(providerFailure(plain400, ""), false);
});

test("a finding that talks about the provider's failure modes still prints", () => {
  // Each of these is a plausible review comment on real code. If any one of
  // them flipped the exit code, the review that found it would be swallowed
  // and the run would report an outage instead.
  const findings = [
    '{"comments":[{"content":"this loop has no rate limit and no backoff"}]}',
    '{"comments":[{"content":"this branch returns 401 before the retry, so status === 429 is unreachable"}]}',
    '{"comments":[{"content":"the 403 path is swallowed; check res.status === 403 explicitly"}]}',
    '{"comments":[{"content":"`invalid credential` is echoed back to the caller; it leaks the key id"}]}',
    '{"comments":[{"content":"this is not a provider problem, the parser rejects the response body"}]}',
  ];
  for (const text of findings) {
    assert.equal(providerFailure("", text), false, `a finding must print, not exit 2: ${text}`);
  }
});
