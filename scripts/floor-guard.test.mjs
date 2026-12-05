import assert from "node:assert/strict";
import test from "node:test";
import { codeOnly, isFloorSource, newViolations, scanText } from "./lib/floor.mjs";

test("counts application rules in source", () => {
  const counts = scanText(
    "packages/miniapp/src/example.ts",
    [
      "export async function load() {",
      "  try { await fetch('/'); } catch (error) { throw error; }",
      "}",
    ].join("\n"),
  );
  assert.equal(counts.async, 1);
  assert.equal(counts.await, 1);
  assert.equal(counts["try-catch"], 2);
  assert.equal(counts.throw, 1);
});

test("a test file is exempt from the application rules but not from a skip", () => {
  const path = "packages/miniapp/src/example.test.ts";
  const counts = scanText(path, "it.skip('x', async () => { await go(); });");
  assert.equal(counts["skipped-test"], 1);
  assert.equal(counts.async, undefined);
  assert.equal(counts.await, undefined);
});

test("a suppression comment is counted even though it is a comment", () => {
  const counts = scanText(
    "packages/miniapp/src/example.ts",
    "// biome-ignore lint/suspicious/noExplicitAny: legacy\nexport const x = 1;\n",
  );
  assert.equal(counts.suppression, 1);
});

test("codeOnly removes comments so prose is not a violation", () => {
  assert.equal(codeOnly("// await in a sentence\nconst x = 1;"), "\nconst x = 1;");
});

test("a baseline fails only on an increase", () => {
  const baseline = { async: { "a.ts": 2 }, zod: { "b.ts": 1 } };
  const current = { async: { "a.ts": 2, "new.ts": 1 }, zod: { "b.ts": 1 } };
  const violations = newViolations(baseline, current);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].path, "new.ts");

  assert.deepEqual(newViolations({ async: { "a.ts": 2 } }, { async: { "a.ts": 1 } }), []);
});

test("only workspace source is scanned", () => {
  assert.equal(isFloorSource("packages/miniapp/src/manifest.ts"), true);
  assert.equal(isFloorSource("packages/miniapp/src/manifest.test.ts"), true);
  assert.equal(isFloorSource("packages/miniapp/dist/manifest.js"), false);
  assert.equal(isFloorSource("scripts/floor-guard.mjs"), false);
  assert.equal(isFloorSource("miniapps/canvas/pack/src/bridge.ts"), true);
  assert.equal(isFloorSource("superapps/go/android/app.ts"), false);
});
