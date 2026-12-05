import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The chrome's stylesheet is the package's contract.
 *
 * `@suite/ui/chrome.css` is what Desk, Go and the workbench load. A semantic class that a
 * chrome component renders but the sheet does not define is exactly the bug the workbench
 * showed as an unstyled `MiniappLibrary`: the component shipped, the superapp happened to have a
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
  "add-body",
  "add-drawer",
  "add-group",
  "add-groups",
  "add-head",
  "add-note",
  "add-row",
  "add-row-app",
  "add-row-size",
  "add-row-text",
  "add-row-title",
  "add-search",
  "add-sheet",
  "add-slot",
  "add-slot-plus",
  "add-source-note",
  "app-shelf",
  "app-shelf-add",
  "app-shelf-bar",
  "app-shelf-count",
  "app-shelf-empty",
  "app-shelf-empty-actions",
  "app-shelf-fallback",
  "app-shelf-grid",
  "app-shelf-mark",
  "app-shelf-name",
  "app-shelf-plus",
  "app-shelf-tile",
  "drop-marker",
  "drop-marker-narrow",
  "home-empty-mark",
  "home-suggestion",
  "home-suggestion-add",
  "home-suggestion-app",
  "home-suggestion-title",
  "home-suggestions",
  "move-grid",
  "move-sheet-body",
  "removed-bar",
  "screen-actions",
  "screen-hint",
  "screen-meta",
  "widget-bar",
  "widget-bar-action",
  "widget-bar-remove",
  "widget-bar-sep",
  "widget-footprint",
  "widget-grip",
  "widget-mark-fallback",
  "widget-open",
  "widget-remove",
  "widget-removed",
  "widget-source",
  "action-danger",
  "action-primary",
  "apps-widget",
  "card-warning",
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
  "edit-toggle",
  "empty",
  "eyebrow",
  "field",
  "field-label",
  "fields",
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
  "notice",
  "pill",
  "pill-dev",
  "pill-superapp",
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
  "visually-hidden",
  "widget-body",
  "widget-head",
  "widget-meta",
  "widget-muted",
  "widget-note",
  "widget-resize",
  "widget-row-track",
  "widget-settings",
  "widget-size",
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
