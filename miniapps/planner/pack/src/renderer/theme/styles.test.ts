import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The stylesheet is a fallback, not the palette.
 *
 * A host paints every role onto the pack's document and marks the root with
 * `data-theme-mode`, so the local values only cover the moment before that happens. Two
 * things keep the split safe and both are easy to undo by accident: the light half must not
 * apply under a host (`:root:not([data-theme-mode])`), and every colour a component names
 * has to be a role rather than a literal. The Canvas defects in #550 came from the first;
 * the notes editor's code chip and its focus halo came from the second.
 */
function repoRoot(): string {
  // The pack's tests may run from the package or from its `pack/` directory, so the
  // working directory is not a reliable anchor. The workspace file is.
  let directory = process.cwd();
  for (;;) {
    if (existsSync(join(directory, "pnpm-workspace.yaml"))) return directory;
    const parent = dirname(directory);
    if (parent === directory) {
      throw new Error(`cannot find the repository root from ${process.cwd()}`);
    }
    directory = parent;
  }
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx$/u.test(entry.name) ? [path] : [];
  });
}

const theme = join(repoRoot(), "miniapps/planner/pack/src/renderer/theme");
const rendererDir = join(theme, "../..");
const styles = readFileSync(join(theme, "styles.css"), "utf8");

describe("the pack's theme contract", () => {
  it("guards the light fallback so a host's own mode always wins", () => {
    expect(styles).toContain("@media (prefers-color-scheme: light)");
    expect(styles).toContain(":root:not([data-theme-mode])");
  });

  it("points every colour alias at a role", () => {
    const aliases = [...styles.matchAll(/(--color-[a-z0-9-]+):\s*([^;]+);/gu)];
    expect(aliases.length).toBeGreaterThan(0);
    for (const [, name, value] of aliases) {
      expect(value, `${name} names a literal`).toContain("var(--");
    }
  });

  it("never leaves a ring offset at Tailwind's white default", () => {
    // `ring-offset-2` on its own paints `#fff` in the gap. In dark mode that is a white
    // halo around the control, so every offset has to name the surface it sits on.
    for (const file of sourceFiles(rendererDir)) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line.includes("ring-offset-2")) continue;
        expect(line, `${file} leaves the ring offset white`).toContain("ring-offset-[var(");
      }
    }
  });
});
