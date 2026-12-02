import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Dark tokens have to reach a pack that a host has painted.
 *
 * Desk and Go resolve the mode and mark the document root with `data-theme-mode`, and
 * they also set the `dark` class. Canvas used to scope its local dark values under
 * `.dark:not([data-theme-mode])`, a standalone guard that skipped every host — so the
 * light `--sheen` (`rgba(255, 255, 255, 0.9)`) painted a white halo behind dark cards.
 *
 * A stylesheet is the only place this can be checked: jsdom has no cascade for custom
 * properties across media queries, so the proof is the rules themselves. `focusRing` and
 * `modePalette` already read sibling sheets this way.
 */
function read(name: string): string {
  const candidates = [`packs/canvas/src/styles/${name}`, `src/styles/${name}`];
  for (const candidate of candidates) {
    try {
      return readFileSync(candidate, "utf8");
    } catch {}
  }
  throw new Error(`could not read ${name} from ${process.cwd()}`);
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

const light = declarations(bodyAfter(global, ":root {"));
const dark = declarations(
  bodyAfter(global, '.dark:not([data-theme-mode]),\n[data-theme-mode="dark"] {'),
);
const media = bodyAfter(global, "@media (prefers-color-scheme: dark)");
const standaloneDark = declarations(bodyAfter(media, ":root:not([data-theme-mode]) {"));

/**
 * Every Canvas-local token that has a dark value. The host repaints the shared roles
 * (`--surface`, `--ink`, the hues) with `!important` or inline, so these are the ones that
 * actually change the picture under a host — `--sheen` is what made the halo.
 */
const LOCAL_DARK_TOKENS = [
  "--surface-translucent",
  "--lens-dim-opacity",
  "--canvas",
  "--canvas-bg",
  "--rf-dot",
  "--card-shadow",
  "--sheen",
  "--segmented-bg",
  "--section-slate",
  "--section-blue",
  "--section-green",
  "--section-amber",
  "--section-rose",
  "--section-violet",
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
    expect(selector).toContain('.dark:not([data-theme-mode])');
    expect(selector).toContain('[data-theme-mode="dark"]');
    // A forced light theme on a dark desktop must not match the dark block.
    expect(selector).not.toContain('[data-theme-mode="light"]');
  });

  it("gives every dark token a value in the host path", () => {
    for (const token of LOCAL_DARK_TOKENS) {
      expect(dark.get(token), token).toBeDefined();
    }
    // An alias (`--canvas-bg: var(--canvas)`) is the same declaration in both blocks; the
    // literals are the ones that have to change.
    for (const token of [
      "--surface-translucent",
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
    expect(variant).toContain('.dark');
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
