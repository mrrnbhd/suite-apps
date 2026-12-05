/**
 * The lint ratchet, shared by the whole-tree and changed-file gates.
 *
 * Biome's JSON report is the only stable source of per-file findings: the text
 * reporter truncates at 20 diagnostics unless asked otherwise and mixes the
 * formatter and the linter. A key is `path|category|severity`, so a file that
 * trades one accessibility error for another still counts as the same finding
 * only when the category matches.
 */

/** The severities that block. Infos are style advice, not a finding. */
const BLOCKING = new Set(["error", "warning"]);

export function normalizePath(path) {
  return String(path ?? "")
    .replaceAll("\\", "/")
    .replace(/^\.\//u, "");
}

/** Count findings from a Biome JSON report, keyed path|category|severity. */
export function findingsFromReport(report) {
  const counts = new Map();
  for (const diagnostic of report?.diagnostics ?? []) {
    if (!BLOCKING.has(diagnostic.severity)) continue;
    const path = normalizePath(diagnostic.location?.path);
    if (path.length === 0) continue;
    const key = `${path}|${diagnostic.category}|${diagnostic.severity}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** A stable object from a count map, for a committed baseline. */
export function toBaseline(counts) {
  const findings = {};
  for (const key of [...counts.keys()].sort()) findings[key] = counts.get(key);
  return findings;
}

/** Error and warning totals, for the summary line and the CONSTRAINTS row. */
export function totals(counts) {
  let errors = 0;
  let warnings = 0;
  for (const [key, count] of counts) {
    if (key.endsWith("|error")) errors += count;
    if (key.endsWith("|warning")) warnings += count;
  }
  return { errors, warnings };
}

/** Findings that are new or larger than the recorded baseline. */
export function newFindings(baseline, current) {
  const violations = [];
  for (const [key, count] of current) {
    const allowed = baseline[key] ?? 0;
    if (count > allowed) {
      const [path, category, severity] = key.split("|");
      violations.push({ path, category, severity, count, allowed });
    }
  }
  return violations.sort((left, right) =>
    `${left.path}|${left.category}`.localeCompare(`${right.path}|${right.category}`),
  );
}

/** Paths with any recorded finding, for a clear report. */
export function filesWithFindings(counts) {
  return new Set([...counts.keys()].map((key) => key.split("|")[0]));
}
