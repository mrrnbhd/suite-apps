import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  archivePathFor,
  entryProblems,
  formatMatrix,
  READINESS_MINIAPPS,
  summarizeContributions,
  summarizeTestReport,
} from "./miniapp-readiness.mjs";

const encoder = new TextEncoder();

function builtPage(extra = "") {
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self';"><script type="module" src="./assets/index-abc.js"></script>${extra}`;
}

describe("the miniapp readiness command", () => {
  it("names the archive from the app, its version and the repository root", () => {
    const budget = READINESS_MINIAPPS.find((miniapp) => miniapp.app === "budget");
    assert.ok(budget);
    assert.equal(
      archivePathFor(budget, "1.2.3", "/repo"),
      "/repo/miniapps/budget/.dev/budget-1.2.3.suiteminiapp",
    );
  });

  it("summarises a contribution map", () => {
    assert.equal(summarizeContributions(undefined), "none");
    assert.equal(summarizeContributions({}), "none");
    assert.equal(
      summarizeContributions({
        providers: [{ kind: "commands" }, { kind: "scopes" }],
        commands: [{ id: "planner.today" }],
      }),
      "commands:1, providers:2",
    );
  });

  it("refuses an entry that would not launch as a miniapp", () => {
    const manifest = { entry: "index.html" };
    assert.deepEqual(
      entryProblems(manifest, new Map([["index.html", encoder.encode(builtPage())]])),
      [],
    );

    const missing = entryProblems(manifest, new Map());
    assert.match(missing[0] ?? "", /not in the archive/u);

    assert.match(
      entryProblems(manifest, new Map([["index.html", encoder.encode("<p>plain page</p>")]]))[0] ??
        "",
      /Content-Security-Policy/u,
    );
    assert.match(
      entryProblems(
        manifest,
        new Map([
          [
            "index.html",
            encoder.encode(
              '<meta http-equiv="Content-Security-Policy" content="default-src *"><script type="module" src="./app.js"></script>',
            ),
          ],
        ]),
      )[0] ?? "",
      /CSP/u,
    );
    assert.match(
      entryProblems(
        manifest,
        new Map([
          [
            "index.html",
            encoder.encode(
              "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; connect-src 'self'\"><p>empty</p>",
            ),
          ],
        ]),
      )[0] ?? "",
      /module script/u,
    );
  });

  it("checks the expected test files against a Vitest JSON report", () => {
    const report = {
      success: true,
      testResults: [
        {
          name: "/repo/miniapps/budget/pack/src/PackRender.test.tsx",
          status: "passed",
          assertionResults: [{ status: "passed" }, { status: "passed" }],
        },
        {
          name: "/repo/miniapps/budget/pack/src/renderer/app/Shell.test.tsx",
          status: "passed",
          assertionResults: [{ status: "passed" }],
        },
      ],
    };
    assert.deepEqual(
      summarizeTestReport(report, ["src/PackRender.test.tsx", "src/renderer/app/Shell.test.tsx"]),
      { ok: true, files: 2, tests: 3, passed: 3, missing: [], failed: [] },
    );

    const missing = summarizeTestReport(report, ["src/Missing.test.tsx"]);
    assert.equal(missing.ok, false);
    assert.deepEqual(missing.missing, ["src/Missing.test.tsx"]);

    const failed = summarizeTestReport(
      {
        success: false,
        testResults: [
          {
            name: "/repo/miniapps/budget/pack/src/PackRender.test.tsx",
            status: "failed",
            assertionResults: [{ status: "failed" }],
          },
        ],
      },
      ["src/PackRender.test.tsx"],
    );
    assert.equal(failed.ok, false);
    assert.deepEqual(failed.failed, ["src/PackRender.test.tsx"]);
  });

  it("prints one matrix row per miniapp with every proof column", () => {
    const rows = READINESS_MINIAPPS.map((miniapp) => ({
      app: miniapp.app,
      version: "1.2.3",
      capabilities: ["documents"],
      optionalCapabilities: ["files"],
      contributions: "none",
      fileCount: 4,
      signature: true,
      shape: true,
      launch: true,
      install: true,
      primary: { ok: true, files: 1, tests: 2, passed: 2 },
      phone: {
        ok: miniapp.phone.length > 0,
        files: miniapp.phone.length,
        tests: miniapp.phone.length,
        passed: miniapp.phone.length,
      },
      phoneAbsent:
        miniapp.phoneAbsent ?? (miniapp.phone.length === 0 ? "no automated phone test" : "absent"),
    }));
    const table = formatMatrix(rows);
    const lines = table.split("\n");
    assert.equal(lines.length, 6, "a header, a divider and four rows");
    assert.match(lines[0] ?? "", /Optional \/ conditional/u);
    assert.match(lines[0] ?? "", /Launch metadata/u);
    assert.match(lines[0] ?? "", /Signature/u);
    assert.match(lines[0] ?? "", /Install\/remove/u);
    assert.match(lines[0] ?? "", /Phone smoke/u);
    assert.match(lines[2] ?? "", /^\| budget /u);
    assert.match(lines[3] ?? "", /^\| planner /u);
    assert.match(lines[4] ?? "", /^\| canvas /u);
    assert.match(lines[5] ?? "", /^\| help /u);
    assert.match(lines[4] ?? "", /no automated phone test; CSS-only, needs the #358 pass/u);
    assert.doesNotMatch(lines[4] ?? "", /#387/u);
  });
});
