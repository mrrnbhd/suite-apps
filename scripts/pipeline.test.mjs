import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PACK_MINIAPPS, packForRepo } from "./lib/packProof.mjs";
import { PIPELINE } from "./lib/pipeline.mjs";

describe("the gate pipeline's pack rows", () => {
  it("marks every miniapp row and no other row as shipping a pack", () => {
    const miniappRows = PIPELINE.filter((row) => row.dir.startsWith("miniapps/"));
    assert.ok(miniappRows.length > 0, "the pipeline names at least one miniapp");

    for (const row of miniappRows) {
      assert.equal(row.pack, true, `${row.repo} ships a miniapp and must carry pack: true`);
    }
    for (const row of PIPELINE.filter((entry) => entry.pack === true)) {
      assert.match(row.dir, /^miniapps\//u, `${row.repo} has pack: true outside miniapps/`);
    }
  });

  it("names a pack builder for every pack row", () => {
    for (const row of PIPELINE.filter((entry) => entry.pack === true)) {
      const pack = packForRepo(row.repo);
      assert.ok(pack, `${row.repo} has no builder in PACK_MINIAPPS`);
      assert.equal(pack.repo, row.repo);
    }
    for (const pack of PACK_MINIAPPS) {
      assert.ok(
        PIPELINE.some((row) => row.repo === pack.repo && row.pack === true),
        `${pack.app} has a builder but no pack row`,
      );
    }
  });
});
