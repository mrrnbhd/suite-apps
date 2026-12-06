import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Canvas's sync sits on the shared protocol, not beside it.
 *
 * The group, the cursor, the pending join, the frame queue and the reconnect
 * policy are `@suite/sync`'s and `@suite/miniapp-runtime/relay`'s. Canvas keeps
 * only the parts that are genuinely its own: its installation key file, the
 * `.canvas` update it publishes, and its contacts decision. The one adapter from
 * the host's opaque-frame relay service to the WebSocket the protocol expects is
 * shared too (`@suite/miniapp-runtime`'s `hostRelaySocket`), because Canvas and
 * Planner had each hand-rolled it and the two copies had already drifted.
 *
 * **A guard that cannot fail is worse than no guard, because it is cited as
 * proof.** The version of this test that shipped with Canvas A only asserted a
 * file named `relaySocket.ts` existed, so a full copy under any other name
 * passed. This one matches the *shape* a copy has to reproduce — the exported
 * factory name and the WebSocket-shaped surface it mints — and refuses it by
 * name wherever it sits under the pack. The self-check at the bottom proves the
 * matcher fires, so the guard cannot rot back into a no-op.
 */
const ROOT = ts.sys.getCurrentDirectory();
const PACK_ROOT = ["miniapps/canvas/pack/src", "pack/src", "src"]
  .map((candidate) => `${ROOT}/${candidate}`)
  .find((candidate) => ts.sys.fileExists(`${candidate}/sync/service.ts`));

const PACK_SRC =
  PACK_ROOT ??
  (() => {
    throw new Error(`Canvas's pack source was not found from ${ROOT}`);
  })();

/** The export every host-relay adapter must carry, shared or copied. */
const ADAPTER_FACTORY = "createHostRelaySocketFactory";

function sourceFiles(): string[] {
  return ts.sys
    .readDirectory(PACK_SRC, [".ts", ".tsx"])
    .filter((file) => !file.endsWith(".test.ts") && !file.endsWith(".test.tsx"))
    .sort();
}

function parse(file: string): ts.SourceFile {
  const source = ts.sys.readFile(file);
  if (source === undefined) throw new Error(`could not read ${file}`);
  return ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true);
}

function importsOf(file: ts.SourceFile): string[] {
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
  visit(file);
  return specifiers;
}

function module(file: string): { imports: string[]; source: string } {
  const parsed = parse(file);
  return { imports: importsOf(parsed), source: ts.sys.readFile(file) ?? "" };
}

/**
 * Whether a file *defines* a host-relay socket adapter rather than importing one.
 *
 * The check is on the shape a copy has to reproduce, not on a filename, and the
 * shape is the same in both copies that ever existed — the shared adapter and the
 * Canvas one this change deleted — even though they disagreed about the pre-open
 * send. A copy therefore fails it however much of the body it renames:
 *
 * 1. It declares the shared factory name (`createHostRelaySocketFactory`), which
 *    the shared module does and no consumer does; **or**
 * 2. it builds a socket *from the host's connection* (the `RelayService["connect"]`
 *    return type), hands that socket back `as RelayWebSocket`, and implements the
 *    four WebSocket events on it. That is the adapter's body under any name.
 */
export function definesHostRelayAdapter(source: string): boolean {
  const declaresFactory = new RegExp(
    `\\b(?:export\\s+)?(?:function|const)\\s+${ADAPTER_FACTORY}\\b`,
    "u",
  ).test(source);
  if (declaresFactory) return true;

  // The host connection's type, written the one way both copies wrote it.
  const buildsFromHostConnection = /RelayService\s*\[\s*["']connect["']\s*\]/u.test(source);
  // The socket is handed back as the protocol's own interface.
  const returnsProtocolSocket = /as\s+RelayWebSocket\b/u.test(source);
  // It implements the WebSocket surface the protocol listens on.
  const implementsWebSocketEvents =
    /addEventListener\s*\(\s*type/u.test(source) &&
    /case\s+["']open["']/u.test(source) &&
    /case\s+["']message["']/u.test(source) &&
    /case\s+["']close["']/u.test(source) &&
    /case\s+["']error["']/u.test(source);

  return buildsFromHostConnection && returnsProtocolSocket && implementsWebSocketEvents;
}

const FILES = sourceFiles().map((file) => ({ file, ...module(file) }));

describe("Canvas's sync imports", () => {
  it("takes the protocol from @suite/sync and the lifecycle from the shared runtime", () => {
    const imports = FILES.flatMap((entry) => entry.imports);
    expect(imports).toContain("@suite/sync");
    expect(imports).toContain("@suite/miniapp-runtime/relay");
  });

  it("declares no `node:` module, because a miniapp has no filesystem or TLS stack", () => {
    for (const entry of FILES) {
      for (const specifier of entry.imports) {
        expect(specifier.startsWith("node:")).toBe(false);
      }
    }
  });
});

describe("no miniapp holds its own host-relay adapter any more", () => {
  it("defines the adapter nowhere in the pack", () => {
    const offenders = FILES.filter((entry) => definesHostRelayAdapter(entry.source)).map((entry) =>
      entry.file.slice(PACK_SRC.length + 1),
    );
    // The adapter is `@suite/miniapp-runtime`'s. A local copy is the drift this
    // test exists to stop: the last time there were two, they disagreed on what a
    // send before the host answers should do.
    expect(offenders).toEqual([]);
  });

  it("imports the shared factory where it opens a host socket", () => {
    const service = FILES.find((entry) => entry.file.endsWith("sync/service.ts"));
    expect(service).toBeDefined();
    expect(service?.imports).toContain("@suite/miniapp-runtime/relay");
    expect(service?.source).toContain(ADAPTER_FACTORY);
  });

  it("cannot be dodged: the matcher fires on both copies that ever existed", () => {
    // The shared adapter's shape: it declares the factory and builds over the host.
    const shared = `
      import type { RelayWebSocket, RelayWebSocketFactory } from "@suite/sync";
      type RelayService = { connect(o: { url: string }): Promise<unknown> };
      export function createHostRelaySocketFactory(options: unknown): RelayWebSocketFactory {
        const queue: string[] = [];
        return (url) => {
          const socket = {
            send(data: string) {},
            close() {},
            addEventListener(type: string, listener: unknown) {
              switch (type) {
                case "open": return;
                case "message": return;
                case "close": return;
                case "error": return;
              }
            },
          };
          return socket as RelayWebSocket;
        };
      }
    `;
    expect(definesHostRelayAdapter(shared)).toBe(true);

    // Canvas's deleted copy, with its factory renamed: no queue, a throw instead,
    // and it only matches on the body — which is the case that used to slip past.
    const renamedCopy = `
      import type { RelayService } from "@suite/miniapp-runtime";
      import type { RelayWebSocket } from "@suite/sync";
      export function makeCanvasSocket(relay: RelayService, fingerprint: string | null) {
        let connection: Awaited<ReturnType<RelayService["connect"]>> | null = null;
        return (url: string) => {
          const socket = {
            send(data: string) {
              if (connection === null) throw new Error("the relay connection is not open");
            },
            close() {},
            addEventListener(type: string, listener: unknown) {
              switch (type) {
                case "open": return;
                case "message": return;
                case "close": return;
                case "error": return;
              }
            },
          };
          return socket as RelayWebSocket;
        };
      }
    `;
    expect(definesHostRelayAdapter(renamedCopy)).toBe(true);

    // A file that merely imports the shared factory, and a protocol consumer that
    // listens on a socket someone else built, are both not adapters.
    const consumer = `
      import { createHostRelaySocketFactory } from "@suite/miniapp-runtime/relay";
      export const socket = (relay: unknown, fingerprint: string | null) =>
        createHostRelaySocketFactory({ relay, fingerprint } as never);
    `;
    expect(definesHostRelayAdapter(consumer)).toBe(false);

    const listener = `
      export function watch(socket: { addEventListener(t: "open" | "message" | "close" | "error", l: () => void): void }) {
        socket.addEventListener("open", () => undefined);
        socket.addEventListener("close", () => undefined);
      }
    `;
    expect(definesHostRelayAdapter(listener)).toBe(false);
  });
});

