import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import type { FilesService } from "@suite/miniapp-runtime";

import { memoryScopedFiles } from "../test/scopedFiles";
import { adoptLegacySyncState, packStoreFiles } from "./files";

const workspaceId = "a".repeat(64);

function files(initial: Record<string, Uint8Array> = {}) {
  const store = memoryScopedFiles(initial);
  return { store, port: packStoreFiles(store.service as unknown as FilesService) };
}

describe("the pack's sync files", () => {
  it("maps a missing scoped file to null and writes atomically through the host", () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const { store, port } = files();
        expect(yield* Effect.promise(() => port.read("sync/cursors/a.json"))).toBeNull();

        yield* Effect.promise(() => port.write("sync/cursors/a.json", new Uint8Array([1, 2])));
        expect(store.paths).toContain("sync/cursors/a.json");
        expect(yield* Effect.promise(() => port.read("sync/cursors/a.json"))).toEqual(
          new Uint8Array([1, 2]),
        );

        yield* Effect.promise(() => port.remove("sync/cursors/a.json"));
        expect(yield* Effect.promise(() => port.read("sync/cursors/a.json"))).toBeNull();
      }),
    ));

  it("adopts the earlier per-workspace layout once, without overwriting current files", () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const legacy = `sync/workspaces/${workspaceId}`;
        const { store, port } = files({
          [`${legacy}/group.mls`]: new Uint8Array([1]),
          [`${legacy}/group.owner`]: new TextEncoder().encode("owned\n"),
          [`${legacy}/relay.json`]: new TextEncoder().encode('{"version":1}'),
          [`${legacy}/cursor.json`]: new TextEncoder().encode('{"version":1,"index":4}'),
          [`${legacy}/pending.json`]: new TextEncoder().encode('{"version":1}'),
          [`sync/cursors/${workspaceId}.json`]: new TextEncoder().encode("current"),
        });

        yield* adoptLegacySyncState(port, workspaceId);

        expect(store.files.get(`sync/groups/${workspaceId}.mls`)).toEqual(new Uint8Array([1]));
        expect(store.files.has(`sync/groups/${workspaceId}.owner`)).toBe(true);
        expect(store.files.has(`sync/relays/${workspaceId}.json`)).toBe(true);
        expect(store.files.get(`sync/cursors/${workspaceId}.json`)).toEqual(
          new TextEncoder().encode("current"),
        );
        expect(store.files.has(`sync/pending/${workspaceId}.json`)).toBe(true);

        // Running it again leaves the already-adopted files alone.
        yield* adoptLegacySyncState(port, workspaceId);
        expect(store.files.get(`sync/groups/${workspaceId}.mls`)).toEqual(new Uint8Array([1]));
      }),
    ));
});
