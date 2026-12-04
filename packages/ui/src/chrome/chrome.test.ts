import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The chrome's stylesheet is the package's contract.
 *
 * `@suite/ui/chrome.css` is what Desk, Go and the workbench load. A semantic class that a
 * chrome component renders but the sheet does not define is exactly the bug the workbench
 * showed as an unstyled `PackLibrary`: the component shipped, the host happened to have a
 * rule, and a third consumer did not. This guard fails instead of leaving a class to luck.
 */
const here = dirname(fileURLToPath(import.meta.url));
const stylesheet = readFileSync(join(here, "chrome.css"), "utf8");
const manifest = JSON.parse(readFileSync(join(here, "..", "..", "package.json"), "utf8")) as {
  exports: Record<string, unknown>;
};

/** The semantic vocabulary the chrome components render, not Tailwind utility classes. */
const VOCABULARY = [
  "action",
  "action-danger",
  "action-primary",
  "apps-widget",
  "card",
  "card-description",
  "card-details",
  "card-dot",
  "card-meta",
  "card-name",
  "card-publisher",
  "card-static",
  "card-top",
  "card-version",
  "card-warning",
  "catalogue-source",
  "command-apps",
  "command-box",
  "command-close",
  "command-field",
  "command-foot",
  "command-head",
  "command-input",
  "command-item-detail",
  "command-items",
  "command-mode",
  "command-modes",
  "command-result",
  "command-result-source",
  "command-result-subtitle",
  "command-results",
  "command-scope-head",
  "command-scope-panel",
  "command-surface",
  "count",
  "edit-add",
  "edit-bar",
  "edit-toggle",
  "empty",
  "eyebrow",
  "field",
  "field-label",
  "fields",
  "grid",
  "hint",
  "home-empty",
  "home-empty-actions",
  "install",
  "install-progress",
  "install-progress-fill",
  "install-progress-indeterminate",
  "install-progress-text",
  "install-progress-track",
  "lede",
  "muted",
  "notice",
  "pill",
  "pill-dev",
  "pill-host",
  "pill-installed",
  "pill-refused",
  "pill-required",
  "pill-update",
  "screen",
  "screen-badge",
  "screen-badges",
  "screen-create",
  "screen-head",
  "screen-rename",
  "screen-rename-input",
  "screen-replacement",
  "screen-replacement-select",
  "screen-row",
  "screen-row-heading",
  "screen-row-name",
  "screen-row-tools",
  "screen-title",
  "screens-list",
  "screens-note",
  "screens-panel",
  "search",
  "section-head",
  "settings-box",
  "settings-choices",
  "settings-danger",
  "settings-head",
  "settings-nav",
  "settings-note",
  "settings-screen",
  "settings-screen-name",
  "settings-screen-tools",
  "settings-screens",
  "settings-section",
  "tile",
  "tile-actions",
  "trust-actions",
  "visually-hidden",
  "widget-body",
  "widget-drag",
  "widget-edit",
  "widget-head",
  "widget-meta",
  "widget-muted",
  "widget-note",
  "widget-resize",
  "widget-row-track",
  "widget-settings",
  "widget-size",
  "widget-size-select",
  "widget-title",
  "widgets",
] as const;

const defined = (className: string): boolean =>
  new RegExp(`\\.${className}(?![a-z0-9-])`, "u").test(stylesheet);

describe("the chrome stylesheet", () => {
  it("is the package's exported stylesheet", () => {
    expect(manifest.exports["./chrome.css"]).toBe("./src/chrome/chrome.css");
  });

  it("defines every semantic class the chrome components render", () => {
    const missing = VOCABULARY.filter((className) => !defined(className));
    expect(missing).toEqual([]);
  });

  it("names no colour of its own", () => {
    const source = stylesheet.replace(/\/\*[\s\S]*?\*\//gu, "");
    expect(source, "a hex colour").not.toMatch(/#[0-9a-f]{3,8}\b/iu);
    expect(source, "a colour function").not.toMatch(/\b(?:rgba?|hsla?)\(/iu);
  });
});
