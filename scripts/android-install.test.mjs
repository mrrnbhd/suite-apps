import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { installBuildSteps } from "../superapps/go/scripts/android.mjs";

/**
 * `android:install` on a fresh clone used to fail with "Could not find the web
 * assets directory: ./dist", because the app's vite build was never in the
 * sequence: a path-filtered pnpm command matched nothing and exited 0. These
 * assertions are the guard that the step stays in, and stays before `cap sync`.
 */
describe("the Android install build", () => {
  const steps = installBuildSteps();
  const index = (predicate) => steps.findIndex(predicate);

  it("builds the workspace libraries first", () => {
    assert.equal(steps[0].command, "pnpm");
    assert.deepEqual(steps[0].args, ["-w", "run", "build:libs"]);
  });

  it("builds the Go web bundle before Capacitor copies it", () => {
    const app = index((step) => step.args?.join(" ") === "--filter @suite/go run build");
    const sync = index((step) => step.args?.includes("cap"));
    assert.ok(app >= 0, "the app build is in the sequence");
    assert.ok(sync > app, "the app build runs before cap sync");
  });

  it("never filters a build by a file path", () => {
    for (const step of steps) {
      for (const arg of step.args ?? []) {
        assert.ok(!arg.includes("/index.js"), `pnpm --filter must name a package, not ${arg}`);
        assert.ok(!arg.endsWith(".ts"), `pnpm --filter must name a package, not ${arg}`);
      }
    }
  });

  it("syncs Android from the app directory", () => {
    const sync = steps.find((step) => step.args?.includes("cap"));
    assert.ok(sync !== undefined);
    assert.ok(typeof sync.cwd === "string", "cap runs in the app");
    assert.ok(
      sync.cwd.replace(/\/+$/u, "").endsWith("superapps/go"),
      `cap runs in the app, not ${sync.cwd}`,
    );
  });
});
