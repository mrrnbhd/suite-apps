import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Dark tokens have to reach a pack that a host has painted.
 *
 * Desk and Go resolve the mode and mark the document root with `data-theme-mode`, and
 * they also set the `dark` class. Canvas used to scope its local dark values under
 * `.dark:not([data-theme-mode])`, a standalone guard that skipped every host — so the
 * light `--sheen` painted a white halo behind dark cards, and `--surface-translucent`
 * left the section pill a light grey chip.
 *
 * A stylesheet is the only place this can be checked: jsdom has no cascade for custom
 * properties across media queries, so the proof is the rules themselves. `focusRing` and
 * `modePalette` already read sibling sheets this way.
 */
const STYLE_DIRS = ["miniapps/canvas/src/styles", "src/styles"] as const;

function stylesDirectory(): string {
  for (const candidate of STYLE_DIRS) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`could not find the styles directory from ${process.cwd()}`);
}

const styles = stylesDirectory();

function read(name: string): string {
  return readFileSync(`${styles}/${name}`, "utf8");
}

const global = read("global.css");
const preview = read("whiteboard-preview.css");

/** The declarations inside the first rule whose selector starts at `selector`. */
function bodyAfter(source: string, selector: string): string {
  const start = source.indexOf(selector);
  expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error(`unclosed ${selector}`);
}

function declarations(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out.set(match[1] as string, (match[2] as string).trim());
  }
  return out;
}

/** Every style rule in a sheet, with the wrappers of an at-rule flattened away. */
function rules(source: string): { selector: string; body: string }[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: { selector: string; body: string }[] = [];
  const stack: { selector: string; bodyStart: number }[] = [];
  let boundary = 0;
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") {
      stack.push({ selector: css.slice(boundary, index).trim(), bodyStart: index + 1 });
      boundary = index + 1;
    } else if (char === "}") {
      const rule = stack.pop();
      // An at-rule wrapper is not a style rule; its children were already collected.
      if (rule !== undefined && !rule.selector.startsWith("@")) {
        out.push({ selector: rule.selector, body: css.slice(rule.bodyStart, index) });
      }
      boundary = index + 1;
    } else if (char === ";") {
      boundary = index + 1;
    }
  }
  return out;
}

const light = declarations(bodyAfter(global, ":root {"));
const dark = declarations(
  bodyAfter(global, '.dark:not([data-theme-mode]),\n[data-theme-mode="dark"] {'),
);
const media = bodyAfter(global, "@media (prefers-color-scheme: dark)");
const standaloneDark = declarations(bodyAfter(media, ":root:not([data-theme-mode]) {"));

/**
 * Every token the dark block overrides. The host repaints the shared roles
 * (`--surface`, `--ink`, the hues) with `!important` or inline, but every one of them is
 * still a fallback here — and the locals are the ones that actually change the picture
 * under a host. The list is the whole block, so a token added there has to be considered.
 */
const DARK_TOKENS = [
  "--surface",
  "--surface-translucent",
  "--hairline",
  "--ink",
  "--ink-muted",
  "--lens-dim-opacity",
  "--canvas",
  "--canvas-bg",
  "--rf-dot",
  "--card-shadow",
  "--sheen",
  "--segmented-bg",
  "--hue-slate",
  "--hue-blue",
  "--hue-green",
  "--hue-amber",
  "--hue-rose",
  "--hue-violet",
  "--section-slate",
  "--section-blue",
  "--section-green",
  "--section-amber",
  "--section-rose",
  "--section-violet",
  "--surface-strong",
  "--accent",
  "--accent-strong",
  "--danger",
  "--success",
  "--warning",
  "--mention-ink",
  "--value-fan-fill",
  "--value-branch-fill",
  "--value-explain-fill",
] as const;

describe("the dark token block under a host", () => {
  it("selects the host's mode attribute as well as the standalone class", () => {
    const selector = global.slice(
      global.indexOf(".dark:not([data-theme-mode]),"),
      global.indexOf("{", global.indexOf(".dark:not([data-theme-mode]),")),
    );
    expect(selector).toContain(".dark:not([data-theme-mode])");
    expect(selector).toContain('[data-theme-mode="dark"]');
    // A forced light theme on a dark desktop must not match the dark block.
    expect(selector).not.toContain('[data-theme-mode="light"]');
  });

  it("gives every dark token a value in the host path", () => {
    for (const token of DARK_TOKENS) {
      expect(dark.get(token), token).toBeDefined();
    }
    // An alias (`--canvas-bg: var(--canvas)`) is the same declaration in both blocks; the
    // literals are the ones that have to change.
    for (const token of [
      "--surface",
      "--surface-translucent",
      "--hairline",
      "--ink",
      "--ink-muted",
      "--lens-dim-opacity",
      "--canvas",
      "--rf-dot",
      "--card-shadow",
      "--sheen",
      "--segmented-bg",
      "--hue-slate",
      "--hue-blue",
      "--hue-green",
      "--hue-amber",
      "--hue-rose",
      "--hue-violet",
      "--surface-strong",
      "--accent",
      "--accent-strong",
      "--danger",
      "--success",
      "--warning",
      "--mention-ink",
      "--value-fan-fill",
      "--value-branch-fill",
      "--value-explain-fill",
    ]) {
      expect(dark.get(token), token).not.toBe(light.get(token));
    }
  });

  it("paints the dark sheen and shadow rather than the light ones", () => {
    expect(light.get("--sheen")).toContain("rgba(255, 255, 255, 0.9)");
    expect(dark.get("--sheen")).toContain("rgba(130, 130, 150, 0.18)");
    expect(dark.get("--card-shadow")).toContain("rgba(0, 0, 0, 0.5)");
    expect(dark.get("--segmented-bg")).toBe("rgba(255, 255, 255, 0.08)");
    // The section pill reads this token; leaving it light is the second visible symptom.
    expect(dark.get("--surface-translucent")).toBe("rgba(28, 28, 30, 0.72)");
  });

  it("keeps the host block in step with the standalone media fallback", () => {
    // One palette, two ways in. A token added to one and not the other is how the
    // standalone fallback drifts from the host it is meant to imitate.
    expect([...dark.keys()].sort()).toEqual([...standaloneDark.keys()].sort());
    for (const [token, value] of dark) {
      expect(standaloneDark.get(token), token).toBe(value);
    }
  });

  it("keeps the light root values as the defaults", () => {
    expect(light.get("--sheen")).toContain("rgba(255, 255, 255, 0.9)");
    expect(light.get("--rf-dot")).toBe("#d6d6db");
    expect(light.get("--canvas")).toBe("#f6f4f1");
  });

  it("fails when a dark token rule lacks the host-mode selector", () => {
    // The guard that caused #550 was a rule scoped only by `.dark`; this catches the next
    // one at the source instead of waiting for a screenshot.
    for (const name of readdirSync(styles).filter((file) => file.endsWith(".css"))) {
      for (const rule of rules(read(name))) {
        const setsTokens = /--[a-z0-9-]+\s*:/.test(rule.body);
        if (!setsTokens || !/\.dark\b/.test(rule.selector)) continue;
        expect(rule.selector, `${name}: ${rule.selector}`).toContain(
          '[data-theme-mode="dark"]',
        );
      }
    }
  });

  it("applies the same host mode to the rules that cannot use a role", () => {
    for (const selector of [
      '[data-theme-mode="dark"] select',
      '[data-theme-mode="dark"] .connector-dot',
      '[data-theme-mode="dark"] .connector-peer-ring',
      '[data-theme-mode="dark"] .connector-grab',
      '[data-theme-mode="dark"] .section-connector__dot',
    ]) {
      expect(global, selector).toContain(selector);
    }
  });

  it("teaches Tailwind's dark variant about the host attribute", () => {
    const start = global.indexOf("@custom-variant dark");
    const variant = global.slice(start, global.indexOf(")", start));
    expect(variant).toContain(".dark");
    expect(variant).toContain('[data-theme-mode="dark"]');
  });
});

describe("the whiteboard preview under a host", () => {
  it("keys off the mode attribute the host actually writes", () => {
    expect(preview).toContain('[data-theme-mode="dark"]');
    // `data-theme` carries the preset id (`suite`, `warm`), never `dark`, so this used to
    // be a selector that could not match.
    expect(preview).not.toContain('[data-theme="dark"]');
  });
});
