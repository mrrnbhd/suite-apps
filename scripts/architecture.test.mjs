import assert from "node:assert/strict";
import test from "node:test";
import {
  ARCHITECTURE_DEBT,
  edgeAllowed,
  inspectProjectEdges,
  projectKind,
} from "./lib/architecture.mjs";

test("projectKind names the six package roles and the apps", () => {
  assert.equal(projectKind("superapps/desk"), "app");
  assert.equal(projectKind("miniapps/chat"), "app");
  assert.equal(projectKind("packages/miniapp"), "contract");
  assert.equal(projectKind("packages/sync"), "contract");
  assert.equal(projectKind("packages/miniapp-runtime"), "runtime");
  assert.equal(projectKind("packages/superapp-runtime"), "runtime");
  assert.equal(projectKind("packages/ui"), "ui");
  assert.equal(projectKind("packages/theme"), "theme");
  assert.equal(projectKind("services/relay"), "service");
});

test("the direction allows an app to reach a runtime but not another app", () => {
  assert.equal(
    edgeAllowed("app", "runtime", "@suite/budget", "@suite/miniapp-runtime").allowed,
    true,
  );
  assert.equal(edgeAllowed("app", "app", "@suite/budget", "@suite/canvas").allowed, false);
});

test("a runtime reaches a contract, not another runtime", () => {
  assert.equal(
    edgeAllowed("runtime", "contract", "@suite/miniapp-runtime", "@suite/sync").allowed,
    true,
  );
  assert.equal(
    edgeAllowed("runtime", "runtime", "@suite/superapp-runtime", "@suite/miniapp-runtime", [])
      .allowed,
    false,
  );
});

test("a recorded exception is the only way through a forbidden edge", () => {
  const projects = [
    {
      name: "@suite/superapp-runtime",
      dir: "packages/superapp-runtime",
      dependencies: ["@suite/miniapp-runtime"],
    },
    { name: "@suite/miniapp-runtime", dir: "packages/miniapp-runtime", dependencies: [] },
  ];
  const result = inspectProjectEdges(projects, ARCHITECTURE_DEBT);
  assert.deepEqual(result.violations, []);
  assert.equal(result.used.length, 1);

  const expired = [{ ...ARCHITECTURE_DEBT[0], expires: "2020-01-01" }];
  const failed = inspectProjectEdges(projects, expired);
  assert.equal(failed.violations.length, 1);
  assert.match(failed.violations[0].detail, /expired/u);
});

test("an unrecorded app-to-app edge is a violation", () => {
  const projects = [
    { name: "@suite/canvas", dir: "miniapps/canvas", dependencies: ["@suite/budget"] },
    { name: "@suite/budget", dir: "miniapps/budget", dependencies: [] },
  ];
  const result = inspectProjectEdges(projects, ARCHITECTURE_DEBT);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].rule, "package-direction");
});
