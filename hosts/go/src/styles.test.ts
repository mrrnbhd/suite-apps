import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The shell names no colour.
 *
 * Suite Go is a host: it resolves the preset, hands every role to `@suite/theme` and paints
 * the result onto the document. A literal in this stylesheet would therefore be the one
 * value the theme cannot change, and in the wrong mode it paints light ink on a dark page.
 * The guard is a source scan because the failure is invisible to a unit test otherwise.
 */
function stylesheet(): string {
  for (const candidate of [
    join(process.cwd(), "src/styles.css"),
    join(process.cwd(), "hosts/go/src/styles.css"),
  ]) {
    if (existsSync(candidate)) return readFileSync(candidate, "utf8");
  }
  throw new Error(`cannot find styles.css from ${process.cwd()}`);
}

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//gu, "");
}

describe("the shell stylesheet", () => {
  it("takes every colour from a theme role", () => {
    const source = withoutComments(stylesheet());
    expect(source).toContain("var(--ink)");
    expect(source, "a hex colour in styles.css").not.toMatch(/#[0-9a-f]{3,8}\b/iu);
    expect(source, "a colour function in styles.css").not.toMatch(/\b(?:rgba?|hsla?)\(/iu);
  });
});
