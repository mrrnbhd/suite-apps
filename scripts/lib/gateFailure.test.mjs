import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { failureRecord, formatFailures } from "./gateFailure.mjs";

describe("a gate failure record", () => {
  it("names the stage, command, exit, first and last error and the log", () => {
    const record = failureRecord({
      stage: "row",
      row: "canvas",
      command: "pnpm --filter @suite/canvas run check:full",
      status: 1,
      result: {
        firstError: "FAIL src/a.test.ts",
        lastError: "exit 1",
        log: ".dev/gate-logs/row-canvas.log",
      },
      rerun: "node scripts/gate.mjs --only canvas",
    });
    assert.deepEqual(record, {
      stage: "row",
      row: "canvas",
      command: "pnpm --filter @suite/canvas run check:full",
      exitCode: 1,
      firstError: "FAIL src/a.test.ts",
      lastError: "exit 1",
      log: ".dev/gate-logs/row-canvas.log",
      rerun: "node scripts/gate.mjs --only canvas",
    });
  });

  it("prints a block that names what to run next", () => {
    const block = formatFailures(
      [
        failureRecord({
          stage: "row",
          row: "canvas",
          command: "pnpm --filter @suite/canvas run check:full",
          status: 1,
          result: {
            firstError: "FAIL src/a.test.ts",
            lastError: null,
            log: ".dev/gate-logs/row-canvas.log",
          },
          rerun: "node scripts/gate.mjs --only canvas",
        }),
      ],
      { only: "canvas" },
    );
    assert.match(block, /gate failed/u);
    assert.match(block, /stage {4}row/u);
    assert.match(block, /row {6}canvas/u);
    assert.match(block, /command {2}pnpm --filter @suite\/canvas run check:full/u);
    assert.match(block, /first {4}FAIL src\/a\.test\.ts/u);
    assert.match(block, /log {6}\.dev\/gate-logs\/row-canvas\.log/u);
    assert.match(block, /rerun {4}node scripts\/gate\.mjs --only canvas/u);
  });

  it("prints nothing when nothing failed", () => {
    assert.equal(formatFailures([]), "");
  });

  it("omits a repeated last error rather than printing it twice", () => {
    const block = formatFailures([
      failureRecord({
        stage: "scripts",
        command: "node --test …",
        status: 1,
        result: { firstError: "not ok 1", lastError: "not ok 1", log: null },
        rerun: null,
      }),
    ]);
    assert.equal(block.match(/not ok 1/gu)?.length, 1);
  });
});
