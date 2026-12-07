import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PIPELINE, shardMatrix } from "./lib/pipeline.mjs";
import { parseShard } from "./lib/shard.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

describe("the gate shard value", () => {
  it("accepts an index inside the shard count", () => {
    assert.deepEqual(parseShard("1/2"), { ok: true, index: 1, count: 2 });
    assert.deepEqual(parseShard("3/3"), { ok: true, index: 3, count: 3 });
  });

  it("refuses a value the runner would not accept", () => {
    for (const text of ["0/2", "2/1", "1", "1/0", "-1/2", "one/two", "", null]) {
      const parsed = parseShard(text);
      assert.equal(parsed.ok, false, `${String(text)} is not a shard`);
      assert.match(parsed.reason, /--shard/u);
    }
  });
});

describe("the sharded matrix", () => {
  it("expands a sharded row into one entry per shard and leaves the rest alone", () => {
    const entries = shardMatrix([
      { repo: "canvas", package: "@suite/canvas", shards: 2 },
      { repo: "desk", package: "@suite/desk" },
    ]);

    assert.deepEqual(
      entries.map((entry) => entry.label),
      ["canvas 1/2", "canvas 2/2", "desk"],
    );
    assert.deepEqual(
      entries.map((entry) => entry.shard),
      ["1/2", "2/2", undefined],
    );
  });

  it("declares shards only where the test command forwards the gate shard", () => {
    const sharded = PIPELINE.filter((row) => row.shards !== undefined);
    assert.ok(sharded.length > 0, "at least one row is sharded");

    for (const row of sharded) {
      assert.ok(Number.isInteger(row.shards) && row.shards >= 2, `${row.repo} has real shards`);
      const manifest = JSON.parse(readFileSync(join(ROOT, row.dir, "package.json"), "utf8"));
      const test = manifest.scripts?.test ?? "";
      assert.match(test, /test-shard\.mjs/u, `${row.repo}'s test script forwards SUITE_GATE_SHARD`);
    }
  });
});
