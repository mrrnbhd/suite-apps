#!/usr/bin/env node
/**
 * The tracker's rules, enforced.
 *
 * The problem this exists for is not untidiness. Zero of the eight pull requests
 * merged between 2026-12-05 and 2026-12-07 referenced an issue, so "Done when"
 * never fired, the issue stayed open, and the tracker drifted from the tree until
 * nobody read it. A rule that only lives in a tutorial nobody opens has already
 * failed once; this one runs in `ci` and blocks.
 *
 * Two modes:
 *
 * - `pr --number <n>` runs on every pull request. It fails unless the body closes
 *   an issue, or the pull request carries a `no-task: <reason>` label saying why
 *   it does not. A release bump, a dependency pin and a revert are each a real
 *   change with no task; the label is how that stays honest instead of silent.
 * - `audit` runs nightly. It checks the shape the pull request rules rely on: an
 *   open task has a parent epic, an issue carries exactly one priority, and an
 *   issue is labeled at all.
 *
 * The decision functions are pure and exported so `tracker.test.mjs` can pin
 * them; `gh` is only an edge.
 */
import { execFileSync } from "node:child_process";

/** `Closes #12`, `fixes #12`, `Resolved #12`. GitHub's own closing keywords. */
const CLOSING = /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)\s*:?\s*#(\d+)\b/gi;

/** The label that says "this pull request needs no task", with a stated reason. */
const EXEMPT_PREFIX = "no-task";
/**
 * The same declaration in the body.
 *
 * A label would have to exist in the repository before it can be applied, so every
 * new reason would be a manual label create. That friction is how a check gets
 * worked around instead of satisfied, so the body line is accepted too. The
 * reason is what matters; where it is written is not.
 */
const EXEMPT_BODY = /^no[- ]task:[ \t]*(.*)$/i;
const KIND_LABELS = ["kind:epic", "kind:task", "kind:idea"];
const PRIORITY_LABELS = ["priority:p0", "priority:p1", "priority:p2", "priority:p3"];

/**
 * The issues a pull request body closes.
 *
 * GitHub accepts the same keywords in a fenced block, but a body that illustrates
 * the syntax must not be read as claiming the issue, so fenced code is stripped.
 */
export function closedIssues(body) {
  const prose = stripFences(body ?? "");
  const found = new Set();
  for (const match of prose.matchAll(CLOSING)) found.add(Number(match[1]));
  return [...found].sort((a, b) => a - b);
}

export function stripFences(text) {
  return text.replace(/^ {0,3}(?:```|~~~)[^\n]*\n[\s\S]*?^ {0,3}(?:```|~~~)[^\n]*$/gm, "");
}

/**
 * Why a `no-task:` label does or does not exempt a pull request.
 *
 * A bare `no-task` label is refused: an exemption without a reason is how a
 * tracker rots, and the whole point of the check is that the reason survives the
 * session that made it.
 */
export function exemptionFrom(labels) {
  const match = (labels ?? []).find(
    (name) => name === EXEMPT_PREFIX || name.startsWith(`${EXEMPT_PREFIX}:`),
  );
  if (!match) return { exempt: false, reason: null, problem: null };
  if (match === EXEMPT_PREFIX) {
    return {
      exempt: true,
      reason: null,
      problem: "the `no-task` label needs a reason: use `no-task: <why>`",
    };
  }
  const reason = match.slice(EXEMPT_PREFIX.length + 1).trim();
  if (reason.length === 0) {
    return { exempt: true, reason: null, problem: "the `no-task:` label has an empty reason" };
  }
  return { exempt: true, reason, problem: null };
}

/** The `no-task: <reason>` line in a body, which avoids creating a label per reason. */
export function exemptLine(body) {
  // Leading markdown decoration is trimmed so `> no-task: …` and `- no-task: …`
  // read the same as the bare line, but emphasis is stripped only after the reason
  // is captured, so `**no-task: release**` keeps its word instead of its markers.
  for (const raw of stripFences(body ?? "").split("\n")) {
    const line = raw.replace(/^[\s>*_-]+/, "").trimEnd();
    const match = line.match(EXEMPT_BODY);
    if (!match) continue;
    const reason = match[1]
      .replace(/[*_`]+$/g, "")
      .replace(/^[*_`]+/g, "")
      .trim();
    return reason;
  }
  return null;
}

/**
 * The verdict for one pull request.
 *
 * `ok` is the only field the workflow needs; the rest is the sentence a person
 * reads when it fails.
 */
export function checkPullRequest({ body, labels }) {
  const closes = closedIssues(body);
  const exemption = exemptionFrom(labels);

  if (closes.length > 0) {
    return { ok: true, closes, reason: exemption.reason, message: null };
  }

  // A body line is the preferred spelling: the reason travels with the diff that
  // needed it, and nobody creates a label to satisfy a rule.
  const line = exemptLine(body);
  if (line !== null) {
    if (line.length === 0) {
      return {
        ok: false,
        closes,
        reason: null,
        message: "the `no-task:` line has an empty reason",
      };
    }
    return { ok: true, closes, reason: line, message: null };
  }

  if (exemption.problem) {
    return { ok: false, closes, reason: null, message: exemption.problem };
  }
  if (exemption.exempt) {
    return { ok: true, closes, reason: exemption.reason, message: null };
  }
  return {
    ok: false,
    closes,
    reason: null,
    message: [
      "This pull request closes no issue.",
      "Add a closing line to the body (`Closes #123`) so the task that describes it closes with the change,",
      "or write `no-task: <why this needs no task>` in the body when it genuinely has none.",
    ].join(" "),
  };
}

/**
 * The three headings a task body must carry, matched case-insensitively.
 *
 * Kept to three on purpose. `Context`, `Done when` and `Verification` are what a
 * pull request cannot supply later: why the change exists, what must be true, and
 * the command that proves it. A longer list would stop being read, and the point
 * of the audit is that a person acts on it.
 */
export const REQUIRED_TASK_HEADINGS = [
  { key: "context", label: "Context" },
  { key: "done when", label: "Done when" },
  { key: "verification", label: "Verification" },
];

/**
 * When the body rule starts applying.
 *
 * The 58 tasks opened before this date were written without a template, and the
 * epic rewrite replaces them rather than editing them in place. Holding the whole
 * backlog to a rule it never had would fill the nightly report with 47 lines that
 * nobody acts on, which is how a check stops being read.
 *
 * Set to the day the rule landed, not a later day: a future cutoff would leave
 * the check inert while reading as live, which is the worse of the two failures.
 * Everything opened from that day forward is held to it.
 */
export const BODY_RULE_FROM = "2026-12-07T00:00:00Z";

/** The `##` headings a body carries, lowercased and trimmed.
 *
 * Fenced code is stripped first, like every other claim detector here: a task
 * that pastes a snippet containing `## Verification` must not satisfy the check.
 */
export function headingsOf(body) {
  const prose = stripFences(String(body ?? ""));
  return [...prose.matchAll(/^#{2,3}[ \t]+(.+?)[ \t]*$/gm)].map((match) =>
    match[1]
      // An ATX heading may close with a run of `#`, optionally spaced: `## Context ##`.
      .replace(/[ \t]+#+[ \t]*$/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase(),
  );
}

/**
 * Whether an issue is new enough for the body rule.
 *
 * Parsed rather than compared as strings: the string form is only correct while
 * GitHub emits exactly `YYYY-MM-DDTHH:MM:SSZ`, and a missing date would sort
 * before the cutoff and exempt the issue silently. No date is treated as new, so
 * the rule fails safe.
 */
export function bodyRuleApplies(createdAt) {
  if (!createdAt) return true;
  const at = Date.parse(createdAt);
  if (Number.isNaN(at)) return true;
  return at >= Date.parse(BODY_RULE_FROM);
}

/**
 * The verdict for one issue in the nightly audit.
 *
 * Only the invariants a person would otherwise have to check by hand. An issue
 * may be intentionally unlabeled while it is being triaged, so the audit reports
 * it rather than pretending the tree is clean.
 */
export function auditIssue({ number, labels, state, parent, body, createdAt }) {
  const names = labels ?? [];
  const problems = [];

  const kinds = names.filter((name) => KIND_LABELS.includes(name));
  if (kinds.length === 0) problems.push("no kind label (kind:epic, kind:task or kind:idea)");

  const priorities = names.filter((name) => PRIORITY_LABELS.includes(name));
  if (priorities.length > 1) {
    problems.push(`more than one priority: ${priorities.join(", ")}`);
  }

  // A task that no epic owns cannot roll up, which is the failure this whole file
  // is about. An epic, an idea and a closed issue are exempt.
  if (state === "OPEN" && kinds.includes("kind:task") && (parent ?? null) === null) {
    problems.push("a task with no parent epic");
  }

  // The body shape, for every task whose body was fetched.
  //
  // `null` and `undefined` mean "not fetched", which happens in callers that keep
  // the label and parent checks; an empty string means "fetched, and empty", which
  // is the worst case and is reported as missing all three headings. The audit's
  // own fetch coerces a null GraphQL body to "", so an issue with no body at all
  // lands on the reporting side, not the exempt one.
  if (
    body !== undefined &&
    body !== null &&
    state === "OPEN" &&
    kinds.includes("kind:task") &&
    bodyRuleApplies(createdAt)
  ) {
    const headings = headingsOf(body);
    const missing = REQUIRED_TASK_HEADINGS.filter(({ key }) => !headings.includes(key));
    if (missing.length > 0) {
      const noun = missing.length === 1 ? "heading" : "headings";
      const missingLabels = missing.map(({ label }) => label).join(", ");
      problems.push(`task body is missing the ${missingLabels} ${noun}`);
    }
  }

  return { number, problems };
}

/** The issues that failed, so the caller can print one line each. */
export function auditReport(issues) {
  return issues.map(auditIssue).filter((entry) => entry.problems.length > 0);
}

function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function pullRequest(number) {
  const raw = gh(["pr", "view", String(number), "--json", "body,labels,state"]);
  const view = JSON.parse(raw);
  return {
    body: view.body ?? "",
    labels: (view.labels ?? []).map((label) => label.name),
    state: view.state,
  };
}

/** Every open issue with its labels and its parent, in one GraphQL page set. */
function openIssues() {
  const query = `
    query($cursor: String) {
      repository(owner: "mrrnbhd", name: "suite-apps") {
        issues(states: OPEN, first: 100, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes { number state body createdAt labels(first: 20) { nodes { name } } parent { number } }
        }
      }
    }`;
  const issues = [];
  let cursor = null;
  for (;;) {
    const args = ["api", "graphql", "-f", `query=${query}`];
    if (cursor) args.push("-f", `cursor=${cursor}`);
    const result = JSON.parse(gh(args));
    const page = result.data.repository.issues;
    for (const node of page.nodes) {
      issues.push({
        number: node.number,
        state: node.state,
        body: node.body ?? "",
        createdAt: node.createdAt ?? "",
        labels: node.labels.nodes.map((label) => label.name),
        parent: node.parent?.number ?? null,
      });
    }
    if (!page.pageInfo.hasNextPage) return issues;
    cursor = page.pageInfo.endCursor;
  }
}

function main(argv) {
  const [mode, ...rest] = argv;

  if (mode === "pr") {
    const index = rest.indexOf("--number");
    const number = index === -1 ? process.env.GITHUB_EVENT_PULL_NUMBER : rest[index + 1];
    if (!number) {
      console.error("tracker: pr needs --number <pull request>");
      return 2;
    }
    const verdict = checkPullRequest(pullRequest(number));
    if (!verdict.ok) {
      console.error(`tracker: ${verdict.message}`);
      return 1;
    }
    console.log(
      verdict.reason
        ? `tracker: exempt — ${verdict.reason}`
        : `tracker: closes ${verdict.closes.map((n) => `#${n}`).join(", ")}`,
    );
    return 0;
  }

  if (mode === "audit") {
    const failures = auditReport(openIssues());
    for (const failure of failures) {
      console.log(`#${failure.number}\t${failure.problems.join("; ")}`);
    }
    console.log(`tracker audit: ${failures.length} issue(s) need attention`);
    // Report, do not block the nightly: a newly opened idea may legitimately be
    // unlabeled for an hour, and a red nightly for that trains people to ignore it.
    return 0;
  }

  console.error("usage: tracker.mjs pr --number <n> | audit");
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = main(process.argv.slice(2));
}
