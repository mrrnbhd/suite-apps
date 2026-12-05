import assert from "node:assert/strict";
import test from "node:test";
import {
  filesWithFindings,
  findingsFromReport,
  newFindings,
  normalizePath,
  toBaseline,
  totals,
} from "./lib/lintDebt.mjs";

const report = {
  diagnostics: [
    {
      severity: "error",
      category: "lint/a11y/useSemanticElements",
      location: { path: "domains/ui/src/A.tsx" },
    },
    {
      severity: "error",
      category: "lint/a11y/useSemanticElements",
      location: { path: "domains/ui/src/A.tsx" },
    },
    {
      severity: "warning",
      category: "lint/style/noNonNullAssertion",
      location: { path: "domains/ui/src/B.ts" },
    },
    {
      severity: "info",
      category: "lint/style/useTemplate",
      location: { path: "domains/ui/src/B.ts" },
    },
  ],
};

test("counts blocking findings by path, category and severity", () => {
  const counts = findingsFromReport(report);
  assert.equal(counts.get("domains/ui/src/A.tsx|lint/a11y/useSemanticElements|error"), 2);
  assert.equal(counts.get("domains/ui/src/B.ts|lint/style/noNonNullAssertion|warning"), 1);
  assert.equal(counts.size, 2, "infos are not blocking");
  assert.deepEqual(totals(counts), { errors: 2, warnings: 1 });
});

test("normalizes a windows separator", () => {
  assert.equal(normalizePath(".\\packages\\ui\\A.tsx"), "packages/ui/A.tsx");
});

test("a baseline is stable and a comparison fails only on growth", () => {
  const baseline = toBaseline(findingsFromReport(report));
  const clean = newFindings(baseline, findingsFromReport(report));
  assert.deepEqual(clean, []);

  const grown = findingsFromReport({
    diagnostics: [
      ...report.diagnostics,
      {
        severity: "error",
        category: "lint/a11y/useSemanticElements",
        location: { path: "domains/ui/src/A.tsx" },
      },
    ],
  });
  const violations = newFindings(baseline, grown);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].count, 3);
  assert.equal(violations[0].allowed, 2);
});

test("a new file has no baseline and any finding fails", () => {
  const baseline = toBaseline(findingsFromReport(report));
  const added = findingsFromReport({
    diagnostics: [
      {
        severity: "error",
        category: "assist/source/organizeImports",
        location: { path: "miniapps/chat/src/thread.ts" },
      },
    ],
  });
  assert.equal(newFindings(baseline, added).length, 1);
});

test("files with findings are named by path", () => {
  assert.deepEqual([...filesWithFindings(findingsFromReport(report))].sort(), [
    "domains/ui/src/A.tsx",
    "domains/ui/src/B.ts",
  ]);
});
