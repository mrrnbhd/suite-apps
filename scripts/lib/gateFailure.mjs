/**
 * Run a command, keep its full output on disk, and return what a reader needs
 * when it fails.
 *
 * The full transcript goes to `.dev/gate-logs/<slug>.log`; the console still
 * receives it live, so a person watching a row sees the same thing as before.
 * Only the first and last error lines are kept in memory, because the point is
 * a short record an agent can act on rather than a second copy of the log.
 */
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";

const MAX_LINE = 400;

function errorLines(text) {
  const lines = text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) =>
      /(^|\s)(error|Error|FAIL|failed|not ok|✗|×|AssertionError)|##\[error\]/u.test(line),
    )
    .map((line) => (line.length > MAX_LINE ? `${line.slice(0, MAX_LINE)}…` : line));
  // Prefer a line that carries the assertion or the exit sentence over a progress
  // line that merely names a failing file.
  const named = lines.filter((line) =>
    /(AssertionError|expected|Expected|##\[error\]|ERR_)/u.test(line),
  );
  return named.length > 0 ? [...named, ...lines.filter((line) => !named.includes(line))] : lines;
}

/**
 * `runLogged` resolves `{ status, firstError, lastError, log }` and never throws
 * for a non-zero exit.
 */
export function runLogged({ command, args, cwd, logDir, slug, stream = true }) {
  mkdirSync(logDir, { recursive: true });
  const log = join(logDir, `${slug}.log`);
  const file = createWriteStream(log);
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let collected = "";
    const keep = (chunk) => {
      const text = chunk.toString();
      collected += text;
      if (collected.length > 200_000) collected = collected.slice(-200_000);
      if (stream) process.stdout.write(text);
      file.write(text);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.once("error", (error) => {
      const text = `spawn failed: ${error.message}`;
      if (stream) process.stdout.write(`${text}\n`);
      file.end(`${text}\n`, () =>
        resolvePromise({ status: 1, firstError: text, lastError: text, log }),
      );
    });
    child.once("close", (status) => {
      file.end(() => {
        const lines = errorLines(collected);
        resolvePromise({
          status: status ?? 1,
          firstError: lines[0] ?? null,
          lastError: lines.at(-1) ?? null,
          log,
        });
      });
    });
  });
}

/** One failure record: what failed, how to run it again, and where the log is. */
export function failureRecord({ stage, row = null, command, status, result, rerun }) {
  return {
    stage,
    row,
    command,
    exitCode: status,
    firstError: result?.firstError ?? null,
    lastError: result?.lastError ?? null,
    log: result?.log ?? null,
    rerun,
  };
}

/** The short block a reader or an agent can act on without opening the log. */
export function formatFailures(failures, { only = null } = {}) {
  if (failures.length === 0) return "";
  const out = ["", "gate failed", ""];
  for (const failure of failures) {
    out.push(`  stage    ${failure.stage}`);
    if (failure.row !== null) out.push(`  row      ${failure.row}`);
    out.push(`  command  ${failure.command}`);
    out.push(`  exit     ${failure.exitCode}`);
    if (failure.firstError !== null) out.push(`  first    ${failure.firstError}`);
    if (failure.lastError !== null && failure.lastError !== failure.firstError) {
      out.push(`  last     ${failure.lastError}`);
    }
    if (failure.log !== null) out.push(`  log      ${failure.log}`);
    if (failure.rerun !== null) out.push(`  rerun    ${failure.rerun}`);
    out.push("");
  }
  if (only !== null) out.push(`  narrow   node scripts/gate.mjs --only ${only}`);
  out.push("");
  return out.join("\n");
}
