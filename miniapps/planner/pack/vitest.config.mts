import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const runtime = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/index.ts", import.meta.url),
);
const relay = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/relay.ts", import.meta.url),
);
const sync = fileURLToPath(new URL("../../../packages/sync/src/index.ts", import.meta.url));
const ui = fileURLToPath(new URL("../../../packages/ui/src/index.ts", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

export default defineConfig({
  // The config lives with the pack, but the command runs from the app so no
  // `node_modules` appears under `pack/`. Pin the root so each project's
  // `include` is read from the pack directory, and keep Vitest's cache with the
  // build output. The shared runtime's own suites run in the gate prelude.
  root: fileURLToPath(new URL(".", import.meta.url)),
  server: { fs: { allow: [repoRoot] } },
  cacheDir: fileURLToPath(new URL("../.dev/vitest", import.meta.url)),
  resolve: {
    alias: [
      { find: /^@suite\/miniapp-runtime\/relay$/, replacement: relay },
      { find: /^@suite\/miniapp-runtime$/, replacement: runtime },
      { find: /^@suite\/sync$/, replacement: sync },
      { find: /^@suite\/ui$/, replacement: ui },
    ],
  },
  test: {
    testTimeout: 20_000,
    projects: [
      {
        test: {
          name: "planner-core",
          environment: "node",
          include: ["src/core/**/*.test.ts"],
        },
      },
      {
        // Sync runs a real WebSocket to a real headless relay, so it is a Node suite.
        test: {
          name: "planner-sync",
          environment: "node",
          include: ["src/sync/**/*.test.ts"],
        },
      },
      {
        plugins: [react()],
        test: {
          name: "planner-pack",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: ["src/core/**", "src/sync/**"],
          setupFiles: ["./src/renderer/test/setup.ts"],
        },
      },
    ],
  },
});
