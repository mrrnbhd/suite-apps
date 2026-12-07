#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const EXCLUDES = [
  ".dev/**",
  ".artifacts/**",
  ".flatpak-builder/**",
  "node_modules/**",
  "dist/**",
  ".opencode/**",
  ".agents/**",
  ".commandcode/**",
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.spec.ts",
  "**/*.spec.tsx",
].join(",");

export const DEFAULTS = {
  effort: "low",
  // Matches both CI surfaces. 200k was only ever the per-group default, and a
  // real local run measured one group at ~243k, so the old value failed every
  // item on `token_budget_reached` before the review started. Upstream's own
  // example pairs this cap with `low` effort.
  //
  // This is headroom, not an expected spend: on a normal change the review
  // uses a few hundred thousand tokens and stops itself on `effort: low`.
  // `--budget` exists for the rare run that needs more, not to be reached.
  budget: 10_000_000,
  maxTokens: 120_000,
  concurrency: 4,
  gitProcs: 4,
  timeout: 10,
};

function usage() {
  console.log(`Usage: review.mjs [options]

  --from <ref>        Base ref (default: main)
  --to <ref>          Target ref (default: HEAD with --from)
  --commit <sha>      Review one commit instead of a range
  --workspace         Review the working tree instead of a range
  --effort <level>    low | medium | high (default: ${DEFAULTS.effort})
  --budget <n>        Total input+output token cap (default: ${DEFAULTS.budget})
  --max-tokens <n>    Prompt ceiling per subtask (default: ${DEFAULTS.maxTokens})
  --provider <name>   Override the configured provider
  --model <name>      Override the configured model
  --output <path>     Write the JSON here instead of .dev/ocr/<timestamp>.json
  --print-preview     Print the free preview and stop
  --check             Run "ocr llm test" first
  -h, --help`);
}

function parseArgs(argv) {
  const out = { from: "main", effort: DEFAULTS.effort, budget: DEFAULTS.budget };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) throw new Error(`${arg} needs a value`);
      i += 1;
      return value;
    };
    switch (arg) {
      case "--from":
        out.from = next();
        break;
      case "--to":
        out.to = next();
        break;
      case "--commit":
        out.commit = next();
        break;
      case "--workspace":
        out.workspace = true;
        break;
      case "--effort":
        out.effort = next();
        break;
      case "--budget":
        out.budget = Number(next());
        break;
      case "--max-tokens":
        out.maxTokens = Number(next());
        break;
      case "--provider":
        out.provider = next();
        break;
      case "--model":
        out.model = next();
        break;
      case "--output":
        out.output = next();
        break;
      case "--print-preview":
        out.printPreview = true;
        break;
      case "--check":
        out.check = true;
        break;
      case "-h":
      case "--help":
        out.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (out.workspace && (out.commit || out.to || out.from !== "main")) {
    throw new Error("--workspace cannot be combined with --from/--to/--commit");
  }
  if (out.commit && (out.to || out.workspace)) {
    throw new Error("--commit cannot be combined with --to/--workspace");
  }
  if (!["low", "medium", "high"].includes(out.effort)) {
    throw new Error("--effort must be low, medium, or high");
  }
  if (!Number.isFinite(out.budget) || out.budget <= 0) {
    throw new Error("--budget must be a positive number");
  }
  if (out.maxTokens !== undefined && (!Number.isFinite(out.maxTokens) || out.maxTokens <= 0)) {
    throw new Error("--max-tokens must be a positive number");
  }
  return out;
}

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
}

function tryRun(cmd, args, opts = {}) {
  try {
    return { ok: true, stdout: run(cmd, args, opts), stderr: "" };
  } catch (error) {
    return {
      ok: false,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? error.message ?? "",
      status: error.status ?? 1,
    };
  }
}

function modeArgs(args) {
  if (args.workspace) return [];
  if (args.commit) return ["--commit", args.commit];
  const mode = ["--from", args.from];
  if (args.to) mode.push("--to", args.to);
  return mode;
}

function parseJson(text) {
  const start = text.indexOf("{");
  if (start < 0) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
}

function severityCounts(comments) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, other: 0 };
  for (const comment of comments ?? []) {
    const key = comment?.severity;
    if (key in counts) counts[key] += 1;
    else counts.other += 1;
  }
  return counts;
}

function printFindings(comments, limit = 10) {
  const ranked = [...(comments ?? [])].sort((a, b) => {
    const order = { critical: 0, high: 1, medium: 2, low: 3 };
    return (order[a?.severity] ?? 4) - (order[b?.severity] ?? 4);
  });
  for (const comment of ranked.slice(0, limit)) {
    const where = [comment.path, comment.start_line].filter(Boolean).join(":");
    const severity = (comment.severity ?? "unrated").toUpperCase();
    console.log(`\n[${severity}] ${where}`);
    console.log(String(comment.content ?? "").trim());
  }
  if (ranked.length > limit) console.log(`\n… ${ranked.length - limit} more in the JSON output`);
}

/**
 * Whether a failed OCR run failed at the provider rather than in the review.
 *
 * Two questions, asked in that order:
 *
 * 1. **Structure first, from the file the CLI wrote.** `--output` means the
 *    result document is on disk and nowhere else: `stdout` is empty, and both
 *    streams are full of the review's own findings, which are full of braces. So
 *    the one authoritative JSON is parsed once, and its
 *    `coverage.failed[].classification` decides.
 * 2. **Text only as a fallback,** for a failure that never wrote a document — a
 *    crash, a connection that never opened. Those needles are the provider's own
 *    wire forms (an error `type`, a class name), never a status number and never
 *    ordinary English, because a comment about an `if (res.status === 429)`
 *    retry branch must still print.
 *
 * Getting this backwards is the one failure that reads as success, so a finding
 * must never land here and a provider failure must never exit 1 silently.
 */
export function providerFailure(stderr, stdout, resultText = "") {
  const classifications = failedClassifications(resultText);
  if (classifications.length > 0) return classifications.includes("provider");
  return PROVIDER_PHRASES.some((needle) => `${stderr}\n${stdout}`.toLowerCase().includes(needle));
}

/**
 * What the budget stop said, or null when this run did not stop on budget.
 *
 * A budget stop is its own outcome, not a provider fault and not a review: the
 * CLI reports it in `warnings[]` as `token_budget_reached`, the coverage list is
 * empty, and every item is marked failed. It used to fall through to "did not
 * finish", which named two causes when the real one was the cap.
 *
 * `message` is null when the CLI named the warning without a figure. The stop
 * itself is still a stop — presence of the warning decides that, not whether it
 * bothered to explain — so the caller prints the warning it has and falls back
 * to its own sentence.
 */
export function budgetStop(resultText) {
  const warning = resultWarnings(resultText).find((item) => item?.type === "token_budget_reached");
  if (!warning) return null;
  const message = typeof warning.message === "string" ? warning.message.trim() : "";
  return { message: message.length > 0 ? message : null };
}

/**
 * The `warnings` array from a result document, or an empty one.
 *
 * One accessor for both budget helpers: a malformed document whose `warnings`
 * is a truthy non-array must return nothing to say, not throw. The failure path
 * is the worst place for a stack trace, so every reader of this document goes
 * through the same guard.
 */
function resultWarnings(text) {
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  return Array.isArray(parsed?.warnings) ? parsed.warnings : [];
}

/** Phrases only a provider emits. Never a status number, never a bare noun. */
const PROVIDER_PHRASES = [
  "credit balance",
  "insufficient credit",
  "spend limit",
  "monthly allowance",
  "usage limit reached",
  "rate_limited",
  "authentication_error",
  "entitlementerror",
  "no such superapp",
  "llm request timeout",
  // The CLI's own wording when the endpoint never answered, measured:
  // `llm request failed: Post "…": dial tcp …: connect: connection refused`.
  "connection refused",
  // OpenCode Go's own refusal: an endpoint that wants a session header answers
  // 400, which is not a review problem and must not read as one.
  "missingsessionid",
];

/**
 * The failed-item classifications from the CLI's result document, or an empty
 * array when the text holds none.
 *
 * An empty result means "there is no report to decide on", which sends the
 * caller to the phrase list rather than inventing a verdict from a document that
 * never finished being written.
 */
function failedClassifications(text) {
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const failed = parsed?.coverage?.failed;
  if (!Array.isArray(failed) || failed.length === 0) return [];
  return failed.map((item) => item?.classification).filter(Boolean);
}

/**
 * The one place the delegation commands are printed. Both failure branches use
 * it, so a changed flag or docs path cannot leave one of them stale.
 */
function printDelegationFallback(mode) {
  console.error(
    "Fallback is delegation mode with the superapp model:\n" +
      `  ocr delegate preview --format json --exclude "${EXCLUDES}" ${mode.join(" ")}\n` +
      `  ocr delegate rule ${mode.join(" ")} --format json <paths>\n` +
      "then review the diffs per docs/developer/how-to/review.md.",
  );
}

/**
 * The CLI's result document, or "" when there is nothing readable there.
 *
 * `existsSync` is true for a directory, and a stale or partially-written file
 * throws; either would abort the failure path with a stack trace instead of the
 * caller-facing message, which is worse than deciding nothing.
 */
function readResultFile(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/**
 * Clears a reused `--output` path, returning a message when it must not.
 *
 * A failed run is classified by the document at this path, so a stale one from
 * a previous run would decide this run's verdict. But the path is the caller's:
 * `--output .dev` is a plausible typo, and `rmSync(…, { recursive: true })`
 * would delete that tree. So a directory is refused, and only a file or a
 * symlink is removed — `force` unlinks a dangling link rather than following it.
 */
export function clearOutputFile(path) {
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing?.isDirectory()) return `--output ${path} is a directory; give a file path.`;
  rmSync(path, { force: true });
  return null;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    usage();
    process.exit(1);
  }
  if (args.help) {
    usage();
    return;
  }

  for (const [cmd, argsList] of [
    ["ocr", ["--version"]],
    ["git", ["--version"]],
  ]) {
    const result = tryRun(cmd, argsList);
    if (!result.ok) {
      console.error(
        `${cmd} is required. ${cmd === "ocr" ? "Install: npm install -g @alibaba-group/open-code-review" : ""}`,
      );
      process.exit(1);
    }
  }

  const gitVersion = run("git", ["--version"]).match(/(\d+)\.(\d+)/);
  if (
    !gitVersion ||
    Number(gitVersion[1]) < 2 ||
    (Number(gitVersion[1]) === 2 && Number(gitVersion[2]) < 41)
  ) {
    console.error("OCR requires Git >= 2.41");
    process.exit(1);
  }

  if (args.check) {
    const check = tryRun("ocr", ["llm", "test"]);
    process.stdout.write(check.stdout);
    process.stderr.write(check.stderr);
    if (!check.ok) {
      console.error("\nOCR cannot reach its provider. See docs/developer/how-to/review.md.");
      process.exit(2);
    }
  }

  const mode = modeArgs(args);
  const previewArgs = [
    "review",
    "--preview",
    "--format",
    "json",
    "--audience",
    "agent",
    ...mode,
    "--exclude",
    EXCLUDES,
  ];
  const preview = tryRun("ocr", previewArgs);
  if (!preview.ok) {
    process.stderr.write(preview.stderr);
    console.error("\nPreview failed before any model call. Check ocr config and git refs.");
    process.exit(1);
  }

  const previewJson = parseJson(preview.stdout);
  const reviewable = previewJson?.reviewable_count ?? previewJson?.reviewable_files?.length ?? 0;
  const total = previewJson?.total_files ?? reviewable;

  if (reviewable === 0) {
    console.log(`No reviewable files (${total} changed, all excluded). Nothing spent.`);
    return;
  }

  console.log(`Reviewable: ${reviewable}/${total} changed files`);
  if (args.printPreview) {
    const files = (previewJson?.files ?? []).filter((file) => file.will_review);
    for (const file of files)
      console.log(`  ${file.path} (${file.status}, +${file.insertions} -${file.deletions})`);
    return;
  }

  const outDir = join(process.cwd(), ".dev", "ocr");
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\..+$/, "");
  const outFile = args.output ? resolve(process.cwd(), args.output) : join(outDir, `${stamp}.json`);
  mkdirSync(dirname(outFile), { recursive: true });
  if (args.output) {
    const refusal = clearOutputFile(outFile);
    if (refusal) {
      console.error(refusal);
      process.exit(1);
    }
  }

  const reviewArgs = [
    "review",
    "--format",
    "json",
    "--audience",
    "agent",
    "--output",
    outFile,
    "--effort",
    args.effort,
    "--max-tokens-budget",
    String(args.budget),
    "--max-tokens",
    String(args.maxTokens ?? DEFAULTS.maxTokens),
    "--concurrency",
    String(DEFAULTS.concurrency),
    "--max-git-procs",
    String(DEFAULTS.gitProcs),
    "--timeout",
    String(DEFAULTS.timeout),
    ...mode,
    "--exclude",
    EXCLUDES,
  ];
  if (args.provider) reviewArgs.push("--provider", args.provider);
  if (args.model) reviewArgs.push("--model", args.model);

  const review = tryRun("ocr", reviewArgs, { timeout: 30 * 60 * 1000 });
  process.stderr.write(review.stderr);

  if (!review.ok) {
    // The CLI writes its result to `--output`, not to stdout, so the document
    // that classifies the failure is the file — when there is one. `main`
    // cleared that path before the run, so this can only be this run's
    // document; a guarded read means an unreadable one decides nothing rather
    // than turning a failure report into a stack trace.
    const written = readResultFile(outFile);
    // Provider first. A run that hit provider quota can also carry a
    // `token_budget_reached` warning, because exhausted retries stop spending —
    // the provider is the root cause there, and reporting the cap would send an
    // operator to raise a number that is not the problem.
    if (providerFailure(review.stderr, review.stdout, written)) {
      console.error("\nOCR provider failed. No automatic retry: a quota loop burns the budget.");
      printDelegationFallback(mode);
      process.exit(2);
    }
    const stop = budgetStop(written);
    if (stop) {
      // Its own outcome: the cap stopped the run, so a retry at the same budget
      // repeats it. Say what the CLI reported, or say the cap plainly when it
      // named the warning without a figure. Exit 2 covers every branch where
      // the review never ran; the message says which one.
      console.error(
        stop.message
          ? `\nOCR stopped at its token budget. ${stop.message}`
          : "\nOCR stopped at its token budget.",
      );
      console.error(
        "Raise it for this run: `--budget <n>`. The default is " +
          `${DEFAULTS.budget.toLocaleString("en-US")} to match CI;\n` +
          "a smaller value fails every item before the review starts.",
      );
      process.exit(2);
    }
    // A completed review is not a failure: it prints its findings and exits 0,
    // so reaching here always means the run did not finish. The message names
    // both causes rather than guessing, because an unfamiliar provider body
    // lands here and the phrase list cannot be made loose enough to catch it
    // without also catching a finding.
    console.error(
      "\nOCR did not finish. Its output matched no known provider failure, so treat it as\n" +
        "either a provider fault or a review fault and read the output above before retrying.\n" +
        "If the provider is at fault, the fallback is available.",
    );
    printDelegationFallback(mode);
    process.exit(1);
  }

  if (!existsSync(outFile)) {
    console.error("OCR reported success but wrote no JSON output.");
    process.exit(1);
  }

  const result = JSON.parse(readFileSync(outFile, "utf8"));
  const comments = result.comments ?? [];
  const counts = severityCounts(comments);
  const summary = result.summary ?? {};
  const model = `${result.llm?.provider ?? "configured"} / ${result.llm?.model ?? "default"}`;

  console.log(`\nOCR ${model}`);
  console.log(`status: ${result.status ?? "unknown"}`);
  console.log(`files: ${summary.files_reviewed ?? reviewable} reviewed`);
  console.log(
    `comments: ${comments.length} (critical ${counts.critical}, high ${counts.high}, ` +
      `medium ${counts.medium}, low ${counts.low}${counts.other ? `, other ${counts.other}` : ""})`,
  );
  console.log(
    `tokens: ${summary.total_tokens ?? "?"} (in ${summary.input_tokens ?? "?"}, ` +
      `out ${summary.output_tokens ?? "?"}${summary.cache_read_tokens ? `, cache read ${summary.cache_read_tokens}` : ""})`,
  );
  console.log(`elapsed: ${summary.elapsed ?? "?"}`);
  console.log(`json: ${outFile}`);

  if (comments.length > 0) printFindings(comments);
  console.log("\nReview-only. This is not the gate.");
}

// A review run is an edge; importing this file for `providerFailure` must not
// start one. The `pathToFileURL` form is what the sibling scripts use: comparing
// a decoded path to `process.argv[1]` breaks on a symlinked or relative argv.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
