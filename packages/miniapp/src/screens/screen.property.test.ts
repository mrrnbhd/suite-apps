import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import fc from "fast-check";
import { parseWith } from "../contracts/parse.js";
import { SUITE_WIDGET_SIZES } from "../contracts/widgets.js";
import { sizeCells, suiteScreenSchema } from "./screen.js";

const widgetsArbitrary = fc
  .array(
    fc.record({
      size: fc.constantFrom(...SUITE_WIDGET_SIZES),
      x: fc.integer({ min: 0, max: 3 }),
      y: fc.integer({ min: 0, max: 60 }),
      settings: fc.option(
        fc.dictionary(fc.stringMatching(/^[a-z][a-z0-9-]{0,15}$/u), fc.string({ maxLength: 20 }), {
          maxKeys: 4,
        }),
        { nil: undefined },
      ),
    }),
    { maxLength: 8 },
  )
  .map((items) =>
    items.map((value, index) => ({
      registryId: `app.widget-${index}`,
      size: value.size,
      x: Math.min(value.x, 4 - sizeCells(value.size).w),
      y: value.y,
      ...(value.settings === undefined ? {} : { settings: value.settings }),
    })),
  );

const screenArbitrary = fc.record({
  id: fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,15}$/u),
  name: fc.string({ minLength: 1, maxLength: 120 }),
  widgets: widgetsArbitrary,
});

describe("the Screen codec", () => {
  it("decodes and encodes a Screen as an identity", () => {
    fc.assert(
      fc.property(screenArbitrary, (screen) => {
        const value = { format: "suite.screen", version: 3, ...screen };
        const decoded = parseWith(suiteScreenSchema, value);
        expect(decoded.ok).toBe(true);
        if (!decoded.ok) return;
        const encoded = Schema.encodeUnknownResult(suiteScreenSchema)(decoded.value, {
          onExcessProperty: "error",
        });
        expect(Result.isSuccess(encoded)).toBe(true);
        if (!Result.isSuccess(encoded)) return;
        expect(parseWith(suiteScreenSchema, encoded.success)).toEqual({
          ok: true,
          value: decoded.value,
        });
      }),
      { numRuns: 50 },
    );
  });

  it("refuses a Screen with a missing required field", () => {
    expect(parseWith(suiteScreenSchema, { format: "suite.screen", version: 3 }).ok).toBe(false);
  });

  it("refuses an unknown field, as it always has", () => {
    const parsed = parseWith(suiteScreenSchema, {
      format: "suite.screen",
      version: 3,
      id: "home",
      name: "Home",
      widgets: [],
      path: "/tmp/home",
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues.some((issue) => issue.path === "path")).toBe(true);
  });
});
