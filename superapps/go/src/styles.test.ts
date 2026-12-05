import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The shell names no colour.
 *
 * Suite Go is a superapp: it resolves the preset, hands every role to `@suite/theme` and paints
 * the result onto the document. A literal in this stylesheet would therefore be the one
 * value the theme cannot change, and in the wrong mode it paints light ink on a dark page.
 * The guard is a source scan because the failure is invisible to a unit test otherwise.
 *
 * The chrome's own rules live in `@suite/ui/chrome.css` now, so the guard follows the
 * import: a literal there would reach Go exactly the same way.
 */
function find(candidates: readonly string[]): string {
  for (const candidate of candidates) {
    if (existsSync(candidate)) return readFileSync(candidate, "utf8");
  }
  throw new Error(`cannot find ${candidates[0]} from ${process.cwd()}`);
}

function stylesheet(): string {
  return find([
    join(process.cwd(), "src/styles.css"),
    join(process.cwd(), "superapps/go/src/styles.css"),
  ]);
}

function sharedChrome(): string {
  return find([
    join(process.cwd(), "../../packages/ui/src/chrome/chrome.css"),
    join(process.cwd(), "packages/ui/src/chrome/chrome.css"),
  ]);
}

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//gu, "");
}

describe("the shell stylesheet", () => {
  it("imports the shared chrome sheet", () => {
    expect(stylesheet()).toContain('@import "@suite/ui/chrome.css";');
  });

  it("takes every colour from a theme role", () => {
    for (const source of [withoutComments(stylesheet()), withoutComments(sharedChrome())]) {
      expect(source).toContain("var(--ink)");
      expect(source, "a hex colour").not.toMatch(/#[0-9a-f]{3,8}\b/iu);
      expect(source, "a colour function").not.toMatch(/\b(?:rgba?|hsla?)\(/iu);
    }
  });

  it("gives the open-tab strip its own row on a phone", () => {
    // The shared bar's strip is inside a flex row with the mark, search, sync and
    // Settings. At phone width those fixed zones consumed the row and the strip
    // shrank to 0px, which read as "no tabs". This rule is the phone answer.
    const css = withoutComments(stylesheet());
    expect(css).toMatch(
      /@media \(max-width: 767px\)[\s\S]*?\.menu-bar-navigation[\s\S]*?flex: 1 0 100%/u,
    );
    expect(css).toMatch(/\.superapp-bar \.menu-bar-navigation \{\s*order: 10;/u);
  });
});
