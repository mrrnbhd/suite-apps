import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { decideFrame } from "./frames.js";

describe("the frame cursor rule", () => {
  it("applies the next frame, replays the past and never skips a gap", () => {
    expect(decideFrame(null, 0)).toEqual({ kind: "apply" });
    expect(decideFrame(0, 0)).toEqual({ kind: "replay" });
    expect(decideFrame(0, 1)).toEqual({ kind: "apply" });
    expect(decideFrame(0, 2)).toEqual({ kind: "gap", missingFrom: 1 });
    expect(decideFrame(null, 3)).toEqual({ kind: "gap", missingFrom: 0 });
  });

  it("is idempotent for every replayed index in a generated log", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000 }),
        fc.integer({ min: 0, max: 1_000 }),
        (cursor, index) => {
          const decision = decideFrame(cursor, index);
          if (index <= cursor) {
            expect(decision).toEqual({ kind: "replay" });
            return true;
          }
          if (index === cursor + 1) {
            expect(decision).toEqual({ kind: "apply" });
            return true;
          }
          expect(decision).toEqual({ kind: "gap", missingFrom: cursor + 1 });
          return true;
        },
      ),
    );
  });

  it("advances one position at a time from any generated start", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200 }), (start) => {
        let cursor: number | null = start === 0 ? null : start;
        for (let index = start; index < start + 50; index += 1) {
          const decision = decideFrame(cursor, index);
          if (decision.kind === "gap") return false;
          if (decision.kind === "apply") cursor = index;
        }
        return cursor === start + 49;
      }),
    );
  });
});
