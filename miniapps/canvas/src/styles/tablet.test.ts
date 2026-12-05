import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The tablet band is CSS, so its proof is the rules themselves.
 *
 * `styles/tablet.css` is the one tablet sheet, and it keys off the shared viewport name rather than
 * a private width. The assertions below name the decisions that make Canvas usable at 834–1199: the
 * library and inspector become edge panels instead of floating over the stage, the panel width
 * leaves the board a column, the touch floor holds without a coarse pointer, and type comes from
 * the host's published scale rather than a Canvas size.
 *
 * A component test in jsdom has no layout engine, so a rendered width would prove nothing here;
 * the rendered half is `LibraryDrawer.test.tsx` (the panel shape follows `useViewport`) and the
 * real-device pass is still the only way to judge the stage.
 */
function read(name: string): string {
  const candidates = [`miniapps/canvas/src/styles/${name}`, `src/styles/${name}`];
  for (const candidate of candidates) {
    try {
      return readFileSync(candidate, "utf8");
    } catch {}
  }
  throw new Error(`could not read ${name} from ${process.cwd()}`);
}

const css = read("tablet.css");

function block(header: string): string {
  const start = css.indexOf(header);
  expect(start, `missing ${header}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(open, index + 1);
    }
  }
  throw new Error(`unclosed ${header}`);
}

const TABLET = 'html[data-viewport="tablet"]';

function ruleAfter(header: string): string {
  const start = css.indexOf(header);
  expect(start, `missing ${header}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open, close + 1);
}

describe("Canvas at tablet width", () => {
  it("answers to the shared viewport name and no private width", () => {
    expect(css).toContain(TABLET);
    // A media query here would be the fourth breakpoint vocabulary the shared hook replaced.
    expect(css).not.toMatch(/@media\s*\([^)]*(?:max|min)-width/u);
  });

  it("turns the library and inspector into edge panels around the board", () => {
    expect(css).toContain("--canvas-side-panel: min(360px, 42vw)");

    const library = ruleAfter(`${TABLET} .library-drawer`);
    expect(library).toContain("inset: 0 auto 0 0");
    expect(library).toContain("width: var(--canvas-side-panel)");

    const inspector = ruleAfter(`${TABLET} .card-inspector`);
    expect(inspector).toContain("inset: 0 0 0 auto");
    expect(inspector).toContain("width: var(--canvas-side-panel)");

    // The board is the stage between the edges.
    expect(block(`${TABLET} .board-surface`)).toContain("min-width: 0");
  });

  it("meets the 44px floor without waiting for a coarse pointer", () => {
    const floor = css.slice(css.indexOf(`${TABLET} .app-bar button`));
    expect(floor).toContain("min-height: max(44px, var(--control-height, 44px))");
    expect(floor).toContain("min-width: max(44px, var(--control-height, 44px))");
    for (const selector of [
      ".dock-button",
      ".library-tab",
      ".library-row-menu",
      ".card-focus__button",
      '[role="dialog"] button',
      '[role="menu"] [role="menuitem"]',
      ".react-flow__controls-button",
    ]) {
      expect(css, selector).toContain(`${TABLET} ${selector}`);
    }
    // The row itself is a target, not only the buttons inside it.
    expect(css).toContain(`${TABLET} .library-row,`);
    expect(floor).toContain(`${TABLET} .library-row,`);
  });

  it("reads type and control sizes from the host's published scale", () => {
    expect(css).toContain("var(--text-body");
    expect(css).toContain("var(--leading-body");
    expect(css).toContain("var(--control-height");
  });

  it("retires Canvas's private 720 and 900 width queries", () => {
    const global = read("global.css");
    expect(global).not.toMatch(/@media\s*\(max-width:\s*(?:720|900)px\)/u);
    expect(global).toContain('html[data-viewport="phone"] .workspace-name');
    expect(global).toContain('html[data-viewport="tablet"] .command-bar');
  });
});
