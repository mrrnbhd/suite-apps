/**
 * The floor, as data.
 *
 * Six rules that block a change without needing a build or a browser. Existing
 * violations are not hidden: `scripts/lib/floorDebt.json` records today's count
 * per file, and a change may only keep or reduce it. A new file starts at zero,
 * so the rule bites immediately.
 */

export const RULES = {
  async: /\basync\b/u,
  await: /\bawait\b/u,
  "try-catch": /\btry\s*\{|\bcatch\s*(?:\(|\{)/u,
  throw: /\bthrow\b/u,
  zod: /\bfrom\s+["']zod["']|\brequire\(\s*["']zod["']\s*\)/u,
  suppression:
    /@ts-ignore|@ts-expect-error|eslint-disable|biome-ignore|istanbul ignore|stryker disable/u,
  "skipped-test": /\.(?:skip|todo)\s*\(/u,
};

/** Which rules apply to a source file, a test file, or a manifest. */
export const RULE_SCOPE = {
  async: "application",
  await: "application",
  "try-catch": "application",
  throw: "application",
  zod: "application",
  suppression: "any-source",
  "skipped-test": "test",
  "zod-dependency": "manifest",
};

const SOURCE_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;
const TEST_FILE = /\.(?:test|spec)\./u;

export function isTestFile(path) {
  return TEST_FILE.test(path);
}

/** Remove line and block comments so a prose mention is not a violation. */
export function codeOnly(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/u, ""))
    .join("\n");
}

/** The number of times a rule fires in a file, or zero. */
export function countRule(rule, text, path) {
  if (RULE_SCOPE[rule] === "manifest") return 0;
  if (RULE_SCOPE[rule] === "test" && !isTestFile(path)) return 0;
  if (RULE_SCOPE[rule] === "application" && isTestFile(path)) return 0;
  const pattern = RULES[rule];
  if (pattern === undefined) return 0;
  const source = rule === "suppression" ? text : codeOnly(text);
  return [...source.matchAll(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`))]
    .length;
}

/** Every rule count for one file, keyed by rule, with zeroes omitted. */
export function scanText(path, text, rules = Object.keys(RULES)) {
  const counts = {};
  for (const rule of rules) {
    const count = countRule(rule, text, path);
    if (count > 0) counts[rule] = count;
  }
  return counts;
}

/** Whether a file path is under a source root the floor owns. */
export function isFloorSource(path) {
  if (!SOURCE_FILE.test(path)) return false;
  if (path.includes("node_modules") || path.includes("/dist/")) return false;
  if (path.includes("/test/") || path.includes("/tests/") || path.includes("/__tests__/"))
    return false;
  if (path.includes("/android/")) return false;
  return (
    /^packages\/[^/]+\/(?:src|scripts)\//u.test(path) ||
    /^superapps\/[^/]+\/(?:src|scripts|e2e)\//u.test(path) ||
    /^miniapps\/[^/]+\/(?:src|pack\/src|scripts)\//u.test(path) ||
    /^services\/[^/]+\/(?:src|scripts|app\/src|packages\/[^/]+\/src)\//u.test(path) ||
    /^studio\/(?:src|scripts)\//u.test(path)
  );
}

/**
 * The difference between two baselines: any rule whose current count is larger
 * than the recorded count. A lower count is a paid-down debt and is allowed.
 */
export function newViolations(baseline, current) {
  const violations = [];
  for (const [rule, files] of Object.entries(current)) {
    for (const [path, count] of Object.entries(files)) {
      const allowed = baseline[rule]?.[path] ?? 0;
      if (count > allowed) {
        violations.push({ rule, path, count, allowed });
      }
    }
  }
  return violations.sort((left, right) =>
    `${left.rule}:${left.path}`.localeCompare(`${right.rule}:${right.path}`),
  );
}
