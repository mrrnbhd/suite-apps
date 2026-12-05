import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PIPELINE } from "./lib/pipeline.mjs";
import {
  evaluateProofOutcome,
  formatProofMarkdown,
  parsePlaywrightReport,
  selectProofApps,
} from "./proof-of-changes.mjs";

describe("desktop proof runner", () => {
  it("selects the remaining desktop app and excludes sync, go and the retired app shells", () => {
    const selected = selectProofApps({ rows: PIPELINE });
    assert.deepEqual(
      selected.map((row) => row.repo),
      ["desk"],
    );
    assert.throws(() => selectProofApps({ only: "canvas", rows: PIPELINE }), /unknown desktop app/);
    assert.throws(() => selectProofApps({ only: "budget", rows: PIPELINE }), /unknown desktop app/);
    assert.throws(() => selectProofApps({ only: "help", rows: PIPELINE }), /unknown desktop app/);
    assert.throws(
      () => selectProofApps({ only: "planner", rows: PIPELINE }),
      /unknown desktop app/,
    );
  });

  it("rejects non-desktop apps when passed to --only", () => {
    assert.throws(() => selectProofApps({ only: "go", rows: PIPELINE }), /unknown desktop app/);
    assert.throws(() => selectProofApps({ only: "sync", rows: PIPELINE }), /unknown desktop app/);
  });

  it("extracts scenario steps from a Playwright JSON report", () => {
    const scenarios = parsePlaywrightReport({
      suites: [
        {
          suites: [
            {
              specs: [
                {
                  title: "assigns a category @proof",
                  ok: true,
                  tests: [
                    {
                      results: [
                        {
                          status: "passed",
                          duration: 1420,
                          steps: [
                            { title: "Open document", duration: 820 },
                            { title: "Assign $100", duration: 400 },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    assert.equal(scenarios.length, 1);
    assert.equal(scenarios[0].status, "passed");
    assert.deepEqual(
      scenarios[0].steps.map((step) => step.title),
      ["Open document", "Assign $100"],
    );
  });

  it("formats a markdown Proof of Changes block with step evidence and artifact links", () => {
    const markdown = formatProofMarkdown({
      commit: "abc1234",
      displayMode: "headless (ozone)",
      results: [
        {
          repo: "desk",
          package: "@suite/desk",
          ok: true,
          durationMs: 1850,
          detail: "passed",
          scenarios: [
            {
              title: "creates a Screen document @proof",
              status: "passed",
              durationMs: 1400,
              steps: [
                { title: "Finish the first run", durationMs: 900, error: null },
                { title: "Create a Focus Screen", durationMs: 300, error: null },
              ],
              error: null,
            },
          ],
          screenshots: [
            { name: "01-home.png", relPath: "desk/01-home.png" },
            { name: "02-focus.png", relPath: "desk/02-focus.png" },
          ],
          trace: { name: "trace.zip", relPath: "desk/trace.zip" },
        },
      ],
    });

    assert.match(markdown, /^## Proof of Changes/u);
    assert.match(markdown, /`abc1234`.*`headless \(ozone\)`.*1\/1 passed/u);
    assert.match(markdown, /Create a Focus Screen \(ok, 0\.3s\)/u);
    assert.match(markdown, /\[02-focus\.png\]\(desk\/02-focus\.png\)/u);
    assert.match(markdown, /\[trace\.zip\]\(desk\/trace\.zip\)/u);
  });

  it("fails when screenshot artifacts are missing or empty", () => {
    const missing = evaluateProofOutcome({
      exitStatus: 0,
      scenarios: [{ status: "passed" }],
      screenshots: [],
      emptyScreenshots: [],
    });
    assert.equal(missing.ok, false);
    assert.match(missing.detail, /no screenshot artifacts/);

    const empty = evaluateProofOutcome({
      exitStatus: 0,
      scenarios: [{ status: "passed" }],
      screenshots: [{ name: "01-open.png", relPath: "desk/01-open.png" }],
      emptyScreenshots: ["02-focus.png"],
    });
    assert.equal(empty.ok, false);
    assert.match(empty.detail, /empty screenshot artifact/);

    const valid = evaluateProofOutcome({
      exitStatus: 0,
      scenarios: [{ status: "passed" }],
      screenshots: [{ name: "01-open.png", relPath: "desk/01-open.png" }],
      emptyScreenshots: [],
    });
    assert.equal(valid.ok, true);
  });
});
