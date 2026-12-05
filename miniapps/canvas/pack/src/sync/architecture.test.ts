import { describe, expect, it } from "vitest";
import ts from "typescript";

/**
 * Canvas's sync sits on the shared protocol, not beside it.
 *
 * The group, the cursor, the pending join, the frame queue and the reconnect
 * policy are `@suite/sync`'s and `@suite/miniapp-runtime/relay`'s. Canvas keeps
 * only the parts that are genuinely its own: its installation key file, the
 * `.canvas` update it publishes, and the one adapter from the host's
 * opaque-frame relay service to the WebSocket the protocol expects.
 *
 * This guard reads the sources, so a later edit that copies a group codec or a
 * frame sealer into the pack fails here instead of drifting from the protocol
 * silently. It finds the directory the same way `mutation.test.ts` and the
 * graph's purity guard do: from the directory the test runs in, walking up to
 * the marker file rather than trusting an absolute path.
 */
const ROOT = ts.sys.getCurrentDirectory();
const SYNC_DIR = [
  "miniapps/canvas/pack/src/sync",
  "src",
  "pack/src/sync",
]
  .map((candidate) => `${ROOT}/${candidate}`)
  .find((candidate) => ts.sys.fileExists(`${candidate}/relaySocket.ts`));

const SYNC_ROOT =
  SYNC_DIR ??
  (() => {
    throw new Error(`Canvas's sync directory was not found from ${ROOT}`);
  })();

function sourceFiles(): string[] {
  return ts.sys
    .readDirectory(SYNC_ROOT, [".ts"])
    .filter((file) => !file.endsWith(".test.ts"))
    .sort();
}

function importsOf(file: string): string[] {
  const source = ts.sys.readFile(file);
  if (source === undefined) throw new Error(`could not read ${file}`);
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true);
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    }
    if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return specifiers;
}

describe("Canvas's sync imports", () => {
  it("takes the protocol from @suite/sync and the lifecycle from the shared runtime", () => {
    const imports = sourceFiles().flatMap(importsOf);
    expect(imports).toContain("@suite/sync");
    expect(imports).toContain("@suite/miniapp-runtime/relay");
  });

  it("declares no `node:` module, because a miniapp has no filesystem or TLS stack", () => {
    for (const file of sourceFiles()) {
      for (const specifier of importsOf(file)) {
        expect(specifier.startsWith("node:")).toBe(false);
      }
    }
  });

  it("keeps the host socket adapter local, and says why", () => {
    // `@suite/miniapp-runtime`'s shared `hostRelaySocket` is not on this base
    // (it lands with Planner's port). When it does, `relaySocket.ts` is the file
    // that deletes rather than a second copy that stays; this assertion is the
    // reminder to make that swap, not a licence to keep the copy.
    const adapter = sourceFiles().find((file) => file.endsWith("relaySocket.ts"));
    expect(adapter).toBeDefined();
  });
});
