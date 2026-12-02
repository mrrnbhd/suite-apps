import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const plannerCore = fileURLToPath(
  new URL("../../../packages/planner-core/src/index.ts", import.meta.url),
);
const runtime = fileURLToPath(
  new URL("../../../packages/pack-runtime/src/index.ts", import.meta.url),
);
const ui = fileURLToPath(new URL("../../../packages/ui/src/index.ts", import.meta.url));
const documentRuntime = fileURLToPath(
  new URL("../../../packages/document-runtime/src/index.ts", import.meta.url),
);
const browserNode = fileURLToPath(new URL("./src/sync/browserNode.ts", import.meta.url));
const browserSyncDesktop = fileURLToPath(
  new URL("./src/sync/browserSyncDesktop.ts", import.meta.url),
);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

export default defineConfig({
  // The config lives with the pack, but the command runs from the app so no
  // `node_modules` appears under `pack/`. Pin the root so each project's
  // `include` is read from the pack directory, and keep Vitest's cache with the
  // build output. Planner is the gate row for the shared packages its document
  // layer depends on, so those suites run here beside the pack's own tests.
  root: fileURLToPath(new URL(".", import.meta.url)),
  server: { fs: { allow: [repoRoot] } },
  cacheDir: fileURLToPath(new URL("../.dev/vitest", import.meta.url)),
  test: {
    testTimeout: 20_000,
    projects: [
      {
        resolve: { alias: { "@suite/planner-core": plannerCore } },
        test: {
          name: "core",
          environment: "node",
          include: ["../../../packages/planner-core/src/**/*.test.ts"],
        },
      },
      {
        // The shared runtime has no app of its own, so Planner's gate runs its
        // contract tests: the replica and the store are what both apps depend on.
        test: {
          name: "document-runtime",
          environment: "node",
          include: ["../../../packages/document-runtime/src/**/*.test.ts"],
        },
      },
      {
        // The desktop sync core Planner and Canvas share. It lives in its own
        // package, and Planner's gate is where it runs: its consumers are the proof.
        test: {
          name: "sync-desktop",
          environment: "node",
          include: ["../../../packages/sync-desktop/src/**/*.test.ts"],
        },
      },
      {
        plugins: [react()],
        resolve: {
          alias: {
            "@suite/planner-core": plannerCore,
            "@suite/document-runtime": documentRuntime,
            "@suite/pack-runtime": runtime,
            "@suite/sync-desktop": browserSyncDesktop,
            "@suite/sync/node": browserNode,
            "@suite/ui": ui,
          },
        },
        test: {
          name: "pack",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          setupFiles: ["./src/renderer/test/setup.ts"],
        },
      },
    ],
  },
});
