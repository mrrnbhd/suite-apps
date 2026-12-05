import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { hasMiniappMark, MINIAPP_MARK_ARTWORK, MiniappMark } from "./MiniappMark.js";

/**
 * One official mark per app.
 *
 * The shared registry copies the drawing out of each app's `icon.svg` so the
 * component can paint it with `currentColor`. This test is what keeps the copy
 * honest: it reads the four files the apps ship and fails when a path drifts.
 */
// Vitest runs with the package as its root, so the repository is two levels up.
const repo = join(process.cwd(), "..", "..");

const OFFICIAL_ICONS: Readonly<Record<string, string>> = {
  canvas: join(repo, "miniapps", "canvas", "assets", "icon.svg"),
  planner: join(repo, "miniapps", "planner", "assets", "icon.svg"),
  budget: join(repo, "miniapps", "budget", "assets", "icon.svg"),
  help: join(repo, "miniapps", "help", "assets", "icon.svg"),
};

function drawnPaths(path: string): readonly string[] {
  const source = readFileSync(path, "utf8");
  return [...source.matchAll(/<path\b[^>]*?\bd="([^"]+)"[^>]*>/gu)]
    .filter((match) => !/\bfill="none"/u.test(match[0]))
    .map((match) => match[1] ?? "");
}

describe("the official app marks", () => {
  it.each(Object.entries(OFFICIAL_ICONS))("copies %s's own icon.svg", (id, path) => {
    expect(MINIAPP_MARK_ARTWORK[id]?.paths).toEqual(drawnPaths(path));
  });

  it("keeps the drawing space each app drew in", () => {
    for (const id of ["canvas", "planner", "budget"]) {
      const source = readFileSync(OFFICIAL_ICONS[id] ?? "", "utf8");
      const viewBox = /viewBox="([^"]+)"/u.exec(source)?.[1];
      expect(MINIAPP_MARK_ARTWORK[id]?.viewBox).toBe(viewBox);
    }
  });

  it("draws the glyph on the themed tile, hidden from assistive tech", () => {
    const html = renderToStaticMarkup(createElement(MiniappMark, { id: "canvas" }));
    expect(html).toContain("bg-[var(--accent)]");
    expect(html).toContain("text-[var(--on-accent)]");
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('aria-hidden="true"');
  });

  it("draws nothing for an app with no official artwork", () => {
    expect(hasMiniappMark("canvas")).toBe(true);
    expect(hasMiniappMark("notes")).toBe(false);
    expect(renderToStaticMarkup(createElement(MiniappMark, { id: "notes" }))).toBe("");
  });
});
