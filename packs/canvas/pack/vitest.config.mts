import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const require = createRequire(import.meta.url);
const reactDir = dirname(require.resolve("react/package.json"));
const reactDomDir = dirname(require.resolve("react-dom/package.json"));
const graph = fileURLToPath(
  new URL("../packages/graph/src/index.ts", import.meta.url),
);
const importer = fileURLToPath(
  new URL("../packages/import-obsidian/src/index.ts", import.meta.url),
);
const runtime = fileURLToPath(
  new URL("../../../packages/pack-runtime/src/index.ts", import.meta.url),
);
const sync = fileURLToPath(
  new URL("../../../services/relay/packages/protocol/src/index.ts", import.meta.url),
);
const syncDesktopRelay = fileURLToPath(
  new URL("../../../packages/sync-desktop/src/relay.ts", import.meta.url),
);
const ui = fileURLToPath(new URL("../../../packages/ui/src/index.ts", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

export default defineConfig({
  // The config lives with the pack, but the command runs from the app so no `node_modules`
  // appears under `pack/`. Pin the root so each project's `include` is read from the pack
  // directory, and keep Vitest's cache with the build output. The graph and import projects
  // point at the pack-owned packages, so the pack gate is where their tests run.
  root: fileURLToPath(new URL(".", import.meta.url)),
  cacheDir: fileURLToPath(new URL("../.dev/vitest", import.meta.url)),
  server: { fs: { allow: [repoRoot] } },
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^react$/, replacement: join(reactDir, "index.js") },
      { find: /^react\/(.*)$/, replacement: join(reactDir, "$1") },
      { find: /^react-dom$/, replacement: join(reactDomDir, "index.js") },
      { find: /^react-dom\/(.*)$/, replacement: join(reactDomDir, "$1") },
      { find: "@suite/graph", replacement: graph },
      { find: "@suite/import-obsidian", replacement: importer },
      { find: "@suite/pack-runtime", replacement: runtime },
      { find: "@suite/sync", replacement: sync },
      { find: "@suite/sync-desktop/relay", replacement: syncDesktopRelay },
      { find: "@suite/ui", replacement: ui },
    ],
    dedupe: ["react", "react-dom"],
  },
  test: {
    testTimeout: 30_000,
    projects: [
      {
        // Canvas's document layer. The shell row used to run these; the pack owns them now.
        extends: true,
        test: {
          name: "graph",
          environment: "node",
          include: ["../packages/graph/src/**/*.test.ts"],
        },
      },
      {
        // The Obsidian importer reads a vault into the same graph, so it runs beside it.
        extends: true,
        test: {
          name: "import-obsidian",
          environment: "node",
          include: ["../packages/import-obsidian/src/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "pack",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "../src/**/*.test.{ts,tsx}"],
          setupFiles: ["../src/test/setup.ts"],
        },
      },
    ],
  },
});
