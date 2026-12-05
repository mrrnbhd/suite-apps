import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LauncherEmpty } from "./LauncherEmpty.js";

function markup(visible: boolean): string {
  return renderToStaticMarkup(createElement(LauncherEmpty, { visible, onHome: vi.fn() }));
}

describe("the launcher empty state", () => {
  it("keeps the surface's id, copy and one way back to Home", () => {
    const html = markup(true);
    for (const fragment of [
      'id="empty"',
      'class="empty-state"',
      "One window, many apps",
      "Nothing is open",
      "Home shows the miniapps on this device and the widgets they declare.",
      'id="open-home"',
      'class="install"',
      "Open Home",
    ]) {
      expect(html).toContain(fragment);
    }
    expect(html).not.toContain('id="empty" class="empty-state" hidden');
  });

  it("is hidden while a tab is active or the first run replaces the chrome", () => {
    expect(markup(false)).toMatch(/id="empty"[^>]*hidden/u);
  });
});
