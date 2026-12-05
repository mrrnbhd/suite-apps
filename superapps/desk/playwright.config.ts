import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  // A cold Electron launch on a CI runner regularly takes longer than the
  // 5s default, and a first assertion that gives up early reads as a broken
  // first run. The per-test timeout above is the real ceiling.
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    trace: "retain-on-failure",
  },
});
