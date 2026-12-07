/**
 * Provider-failure classification: a provider failure must never read as a
 * clean review, and a finding must never read as a provider failure.
 *
 * The classification decides two different exit codes and two different
 * messages, and the difference is what stops a quota loop from burning the
 * budget. It is pure, so it is pinned here rather than by a live provider.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { providerFailure } from "./review.mjs";

test("the provider's own refusals are provider failures", () => {
  const cases = [
    // OpenCode Go refuses a request with no session header, and it is a 400 —
    // the one provider failure that is not a 401/403/429.
    '{"type":"error","error":{"type":"MissingSessionID","message":"Request is missing x-opencode-session"}}',
    '{"error":{"type":"authentication_error","message":"Invalid credential"}}',
    '{"error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}',
    '{"error_class":"rate_limited","status_code":429}',
    "429 Too Many Requests",
    "You have reached your spend limit",
    "credit balance is empty",
    "llm request timeout after 900s",
    "connection refused",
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

test("a bare phrase in a finding does not desynchronise the exit code", () => {
  // The needle is the wire form. A finding that merely talks about rate
  // limiting — a code review of a retry helper, say — must still print.
  const finding = '{"comments":[{"content":"this loop has no rate limit and no backoff"}]}';
  assert.equal(providerFailure("", finding), false);
});
