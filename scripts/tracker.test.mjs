/**
 * The tracker's rules: a check that cannot fail is decoration.
 *
 * Every case below is one of the ways the tracker actually drifted: a pull request
 * that closes nothing, an exemption with no reason, a task with no epic, an issue
 * with two priorities. The pure decisions are pinned here so the workflow is the
 * only thing left untested, and `scripts/gate.mjs` runs this file with the rest.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  auditIssue,
  auditReport,
  BODY_RULE_FROM,
  bodyRuleApplies,
  checkPullRequest,
  closedIssues,
  exemptionFrom,
  REQUIRED_TASK_HEADINGS,
  stripFences,
} from "./tracker.mjs";

describe("a pull request must close a task", () => {
  it("accepts every closing keyword GitHub accepts", () => {
    assert.deepEqual(closedIssues("Closes #12"), [12]);
    assert.deepEqual(closedIssues("closes #12"), [12]);
    assert.deepEqual(closedIssues("Closed #12"), [12]);
    assert.deepEqual(closedIssues("Fixes #7"), [7]);
    assert.deepEqual(closedIssues("fixed #7"), [7]);
    assert.deepEqual(closedIssues("Resolves #30"), [30]);
    assert.deepEqual(closedIssues("resolve: #30"), [30]);
  });

  it("reads several issues and de-duplicates them in order", () => {
    assert.deepEqual(closedIssues("Closes #9 and fixes #3, also closes #9."), [3, 9]);
  });

  it("does not count a closing line that is only an example", () => {
    const body = [
      "This explains the convention.",
      "```",
      "Closes #123",
      "```",
      "and nothing else.",
    ].join("\n");
    assert.deepEqual(closedIssues(body), []);
    assert.deepEqual(closedIssues("~~~\nFixes #1\n~~~"), []);
  });

  it("fails a body that names no issue", () => {
    const verdict = checkPullRequest({ body: "A refactor of the thing.", labels: [] });
    assert.equal(verdict.ok, false);
    assert.match(verdict.message, /closes no issue/);
    assert.match(verdict.message, /no-task: <why this needs no task>/);
  });

  it("passes a body that closes one", () => {
    const verdict = checkPullRequest({ body: "Closes #630", labels: [] });
    assert.equal(verdict.ok, true);
    assert.deepEqual(verdict.closes, [630]);
  });

  it("treats an empty body as closing nothing", () => {
    assert.equal(checkPullRequest({ body: "", labels: [] }).ok, false);
    assert.deepEqual(closedIssues(null), []);
  });
});

describe("the no-task exemption keeps its reason", () => {
  it("accepts a labelled exemption with a reason", () => {
    const verdict = checkPullRequest({ body: "", labels: ["no-task: release bump"] });
    assert.equal(verdict.ok, true);
    assert.equal(verdict.reason, "release bump");
  });

  it("accepts the same declaration in the body, so no label has to be created", () => {
    const verdict = checkPullRequest({ body: "Chore.\n\nno-task: dependency pin\n", labels: [] });
    assert.equal(verdict.ok, true);
    assert.equal(verdict.reason, "dependency pin");
  });

  it("reads the body line in its markdown forms", () => {
    assert.equal(checkPullRequest({ body: "> no-task: revert", labels: [] }).reason, "revert");
    assert.equal(checkPullRequest({ body: "- no-task: typo", labels: [] }).reason, "typo");
    assert.equal(checkPullRequest({ body: "**No-Task:** release", labels: [] }).reason, "release");
  });

  it("ignores a no-task line inside a fenced block", () => {
    assert.equal(
      checkPullRequest({ body: "```\nno-task: not a claim\n```", labels: [] }).ok,
      false,
    );
  });

  it("refuses a body line with no reason", () => {
    const verdict = checkPullRequest({ body: "no-task:", labels: [] });
    assert.equal(verdict.ok, false);
    assert.match(verdict.message, /empty reason/);
  });

  it("refuses a bare label, because an exemption without a reason is how a tracker rots", () => {
    const verdict = checkPullRequest({ body: "", labels: ["no-task"] });
    assert.equal(verdict.ok, false);
    assert.match(verdict.message, /needs a reason/);
  });

  it("refuses an empty reason", () => {
    const verdict = checkPullRequest({ body: "", labels: ["no-task:   "] });
    assert.equal(verdict.ok, false);
    assert.match(verdict.message, /empty reason/);
  });

  it("does not treat a lookalike label as an exemption", () => {
    assert.deepEqual(exemptionFrom(["no-tasks"]), { exempt: false, reason: null, problem: null });
    assert.deepEqual(exemptionFrom([]), { exempt: false, reason: null, problem: null });
  });

  it("prefers a closed issue over an exemption", () => {
    const verdict = checkPullRequest({ body: "Closes #5", labels: ["no-task: typo"] });
    assert.deepEqual(verdict.closes, [5]);
    assert.equal(verdict.reason, "typo");
  });
});

describe("the nightly audit names what a person would otherwise check by hand", () => {
  it("flags a task with no parent epic", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: null,
    });
    assert.deepEqual(result.problems, ["a task with no parent epic"]);
  });

  it("accepts a task under an epic", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
    });
    assert.deepEqual(result.problems, []);
  });

  it("flags a task body without Context, Done when or Verification", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "## Proposal\n\nSplit the stages.\n\n## Acceptance\n\nA failure names its stage.",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(result.problems, [
      "task body is missing the Context, Done when, Verification headings",
    ]);
  });

  it("accepts a task body with the three headings, in any case and depth", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "## Context\n\nWhy.\n\n### Done when\n\nWhat.\n\n## verification\n\n`node scripts/gate.mjs --only canvas`",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(result.problems, []);
  });

  it("ignores a heading that appears inside a fenced block", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "## Context\n\nWhy.\n\n```md\n## Done when\n## Verification\n```",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(result.problems, [
      "task body is missing the Done when, Verification headings",
    ]);
  });

  it("accepts a closing ATX hash run, and a null body counts as no body", () => {
    const closed = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "## Context ##\n\nWhy.\n\n## Done when ##\n\nWhat.\n\n## Verification ##\n\nCommand.",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(closed.problems, []);

    const noBody = auditIssue({
      number: 2,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: null,
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(noBody.problems, []);
  });

  it("reports an empty body as missing every heading", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(result.problems, [
      "task body is missing the Context, Done when, Verification headings",
    ]);
  });

  it("words a single missing heading in the singular", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "## Context\n\nWhy.\n\n## Done when\n\nWhat.",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(result.problems, ["task body is missing the Verification heading"]);
  });

  it("normalises headings: deeper levels ignored, tabs and runs of spaces collapsed", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
      body: "##   Context\t\n\nWhy.\n\n#### Done when\n\nIgnored, too deep.\n\n## Done\t when\n\nWhat.\n\n## Verification\n\nCommand.",
      createdAt: "2026-12-09T10:00:00Z",
    });
    assert.deepEqual(result.problems, []);
  });

  it("leaves the body rule to the caller that fetched a body", () => {
    const result = auditIssue({
      number: 1,
      labels: ["kind:task", "priority:p1"],
      state: "OPEN",
      parent: 630,
    });
    assert.deepEqual(result.problems, []);
  });

  it("does not hold an issue opened before the rule to it", () => {
    const result = auditIssue({
      number: 602,
      labels: ["kind:task", "priority:p2"],
      state: "OPEN",
      parent: 675,
      body: "## Proposal\n\nShard the rows.",
      createdAt: "2026-12-03T10:00:00Z",
    });
    assert.deepEqual(result.problems, []);
  });

  it("exempts an epic, an idea and a closed issue from the parent rule", () => {
    for (const issue of [
      { number: 1, labels: ["kind:epic"], state: "OPEN", parent: null },
      { number: 2, labels: ["kind:idea"], state: "OPEN", parent: null },
      { number: 3, labels: ["kind:task"], state: "CLOSED", parent: null },
    ]) {
      assert.deepEqual(auditIssue(issue).problems, []);
    }
  });

  it("flags more than one priority", () => {
    const result = auditIssue({
      number: 179,
      labels: ["kind:epic", "priority:p1", "priority:p3"],
      state: "OPEN",
      parent: null,
    });
    assert.deepEqual(result.problems, ["more than one priority: priority:p1, priority:p3"]);
  });

  it("flags an issue with no kind label at all", () => {
    const result = auditIssue({ number: 644, labels: [], state: "OPEN", parent: null });
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0], /no kind label/);
  });

  it("derives the cutoff fixtures from the constant, and proves the boundary", () => {
    const before = new Date(Date.parse(BODY_RULE_FROM) - 1000).toISOString();
    const at = BODY_RULE_FROM;
    const after = new Date(Date.parse(BODY_RULE_FROM) + 1000).toISOString();
    assert.equal(bodyRuleApplies(before), false);
    assert.equal(bodyRuleApplies(at), true);
    assert.equal(bodyRuleApplies(after), true);
    // A missing or unparseable date fails safe: the issue is held to the rule.
    assert.equal(bodyRuleApplies(undefined), true);
    assert.equal(bodyRuleApplies("not a date"), true);
  });

  it("keeps the required headings in step with the task template", () => {
    // The template is the source of the labels; a reword there must fail here
    // rather than silently reporting every new task as incomplete.
    const template = readFileSync(
      new URL("../.github/ISSUE_TEMPLATE/task.yml", import.meta.url),
      "utf8",
    );
    for (const { label } of REQUIRED_TASK_HEADINGS) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      assert.match(
        template,
        new RegExp(`^\\s*label: ${escaped}\\s*$`, "m"),
        `task.yml lost the exact ${label} field`,
      );
    }
  });

  it("reports only the issues that failed", () => {
    const report = auditReport([
      { number: 1, labels: ["kind:epic"], state: "OPEN", parent: null },
      { number: 2, labels: [], state: "OPEN", parent: null },
      { number: 3, labels: ["kind:task"], state: "OPEN", parent: 1 },
    ]);
    assert.deepEqual(
      report.map((entry) => entry.number),
      [2],
    );
  });
});

describe("fenced code is not a claim", () => {
  it("strips a fenced block and keeps the prose around it", () => {
    const text = "before\n```ts\ncode\n```\nafter";
    assert.equal(stripFences(text), "before\n\nafter");
  });

  it("leaves prose with no fence untouched", () => {
    assert.equal(stripFences("Closes #1"), "Closes #1");
  });
});
