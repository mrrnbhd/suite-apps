// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";

/**
 * The stylesheet is a fallback, not the palette.
 *
 * A host paints every role onto the miniapp's document and marks the root with
 * `data-theme-mode`, so the local values only cover the moment before that happens. The
 * light half must not apply under a host, and anything the components read as a colour has
 * to be a role: the transaction flags used to be literals here, so their dark pastels
 * painted in a light host because the light half sat behind `:root:not([data-theme-mode])`.
 */
const styles = readFileSync(
  join(fileURLToPath(new URL(".", import.meta.url)), "styles.css"),
  "utf8",
);

describe("the miniapp's theme contract", () => {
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

  it("derives every transaction flag from a theme role", () => {
    const flags = [...styles.matchAll(/(--flag-[a-z]+):\s*([^;]+);/gu)];
    expect(flags.length).toBeGreaterThanOrEqual(6);
    for (const [, name, value] of flags) {
      expect(value, `${name} names a literal`).toContain("var(--");
    }
  });
});
