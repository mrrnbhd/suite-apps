import { copyFileSync, cpSync, mkdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Copy what `tsc` does not.
 *
 * The preloads are CommonJS because a sandboxed preload has no ESM. The chrome
 * page's React tree is built separately by Vite into the same directory; this copy
 * brings only the page's HTML and own stylesheet. Built-in miniapps live in
 * `builtin-miniapps/` as unsigned development directories; they are not packaged
 * and are not copied into `dist/`.
 */
const root = dirname(fileURLToPath(import.meta.url));
const app = join(root, "..");

mkdirSync(join(app, "dist", "preload"), { recursive: true });
copyFileSync(join(app, "src", "preload", "chrome.cjs"), join(app, "dist", "preload", "chrome.cjs"));
copyFileSync(
  join(app, "src", "preload", "overlay.cjs"),
  join(app, "dist", "preload", "overlay.cjs"),
);
copyFileSync(
  join(app, "src", "preload", "miniapp.cjs"),
  join(app, "dist", "preload", "miniapp.cjs"),
);
const renderer = join(app, "src", "renderer");
mkdirSync(join(app, "dist", "renderer"), { recursive: true });
// Copy everything outside `react/`; Vite writes the page's bundle as `chrome.js` and
// `chrome.css` straight into `dist/renderer`. A hand-written file list silently dropped a
// new asset before, so anything outside the React sources comes along.
cpSync(renderer, join(app, "dist", "renderer"), {
  recursive: true,
  filter: (source) => relative(renderer, source).split(/[\\/]/u)[0] !== "react",
});
