import { describe, expect, it } from "vitest";
import { refusalActionLabel } from "./hostProps.js";

describe("the catalogue refusal label", () => {
  it("names the reason a refused action cannot install", () => {
    expect(refusalActionLabel({ refusal: "This pack is not available on this host." })).toBe(
      "Not available on this host",
    );
    expect(refusalActionLabel({ refusal: "This pack needs a newer Suite Desk." })).toBe(
      "Needs a newer Suite Desk",
    );
    expect(refusalActionLabel({ refusal: "The publisher is unknown." })).toBe(
      "Publisher not trusted",
    );
    expect(refusalActionLabel({ refusal: "Something else." })).toBe("Cannot install");
    expect(refusalActionLabel({ refusal: null })).toBe("Cannot install");
  });
});
